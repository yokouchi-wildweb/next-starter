// src/domains/auth/services/server/localLogin.ts

import { z } from "zod";

import type { SessionUser } from "@/domains/core/auth/entities/session";
import { LOCAL_AUTH_ISSUER } from "@/lib/authBackend/server";
import { verifyPassword } from "@/lib/passwordHash/server";
import { userService, formatShortLockMessage, PERMANENT_LOCK_MESSAGE } from "@/domains/core/user/services/server/userService";
import { message as accountLockedMessage } from "@/domains/core/auth/plugs/messages/accountLocked";
import { messagingService } from "@/domains/core/messaging/services/server";
import { auditLogger } from "@/domains/core/auditLog/services/server";
import { findLocalUserByEmail } from "./credentialStore";
import {
  LOGIN_LOCKED_CODE,
  type LoginFailureCode,
  type LoginLockedDetails,
} from "@/domains/core/auth/constants/loginFailure";
import { recordLoginFailure } from "./loginAudit";
import { DomainError } from "@/lib/errors";
import { getServerAuth, isFirebaseServerConfigured } from "@/lib/firebase/server";
import { SESSION_DEFAULT_MAX_AGE_SECONDS } from "@/lib/jwt";
import type { User } from "@/domains/core/user/entities";
import { getRoleCategory } from "@/domains/core/user/constants";
import { authConfig } from "@/domains/auth/config";
import { bindVerifiedIdentity } from "./identity";
import { writePasswordLockState, type PasswordCredentialRow } from "./connections/store";
import { localCredentialOf } from "./identity/identityReads";
import { openTicket } from "./registrationTicket";
import { issueBoundSessionToken } from "./session/establishSession";
import { assertWithdrawnMayReturn } from "./signup/withdrawn";

/**
 * 退会者がパスワードで戻った(withdrawn rejoin): 登録の券を開いた。ルートは券の Cookie を置き、
 * 409 { code: "rejoin_required", next: 本登録フォームの道 } を返す(本登録フォームで同じ users.id に戻す、D63 (3))
 */
export class RejoinRequiredError extends DomainError {
  constructor(
    readonly ticketToken: string,
    readonly ticketExpiresAt: Date,
  ) {
    super("退会済みのアカウントです。本登録フォームから利用を再開できます。", {
      status: 409,
      code: "rejoin_required",
      details: { next: authConfig.signup.afterVerificationPath },
    });
    this.name = "RejoinRequiredError";
  }
}

/** メール + パスワードの失敗を理由で分けた 401(D82: アカウントが無い / パスワードが違う) */
function loginFailure(code: LoginFailureCode): DomainError {
  return new DomainError(authConfig.login.texts.failures[code], { status: 401, code });
}

/**
 * ロック中の 403(D87): code account_locked と details(永続か・一時のロックの残りの分)。message は user のロックの決まりの文のまま
 * (管理者のログインが読む)。利用者の画面は code と details から authConfig.login.texts の文を組む(ロック中に wrong_password は出さない)
 */
function lockedFailure(lockedUntil: Date | null): DomainError {
  const details: LoginLockedDetails = lockedUntil
    ? {
        permanent: false,
        minutesLeft: Math.max(1, Math.ceil((lockedUntil.getTime() - Date.now()) / 60_000)),
        lockedUntil: lockedUntil.toISOString(),
      }
    : { permanent: true, minutesLeft: null, lockedUntil: null };
  return new DomainError(lockedUntil ? formatShortLockMessage(lockedUntil) : PERMANENT_LOCK_MESSAGE, {
    status: 403,
    code: LOGIN_LOCKED_CODE,
    details,
  });
}

export type LocalLoginInput = z.infer<typeof LocalLoginSchema> & {
  ip?: string;
};

// 入力値の形式を検証するためのスキーマ。未入力やフォーマット不正を網羅的に検知する。
const LocalLoginSchema = z.object({
  email: z
    .string({ required_error: "メールアドレスを入力してください" })
    .trim()
    .min(1, { message: "メールアドレスを入力してください" })
    .email({ message: "メールアドレスの形式が不正です" }),
  password: z
    .string({ required_error: "パスワードを入力してください" })
    .min(1, { message: "パスワードを入力してください" }),
});

export type LocalLoginResult = {
  user: SessionUser;
  /** 自前の身元の subject(口 auth のアカウントの id。身元の表 auth_identities の issuer "local" の行) */
  accountId: string;
  session: {
    token: string;
    expiresAt: Date;
    maxAge: number;
  };
  requiresReactivation: boolean;
  /**
   * Firebase Auth にもサインインするためのカスタムトークン(Storage のルール・chatRoom の私用 app・useFirebaseAuthSync の材料)。
   * Firebase のサーバー側が未設定なら null(ローカルログインは Firebase なしで完了する。CLAUDE.md BACKENDS unconfigured)
   */
  firebaseCustomToken: string | null;
};

// 自前のパスワードで入れるロールの区分(authConfig.ownPasswordRoleCategories、既定 admin だけ)であることを確認し、ほかの区分のログインを遮断する。
// 違反時は recordLoginFailure で監査ログを残してから throw する(理由の語は監査の語彙のため not_admin_role のまま)。
async function assertOwnPasswordRole(user: User, email: string): Promise<void> {
  const category = getRoleCategory(user.role);
  if (!category || !authConfig.ownPasswordRoleCategories.includes(category)) {
    await recordLoginFailure({ user, email, reason: "not_admin_role" });
    throw new DomainError("このアカウントではログインできません", { status: 403 });
  }
}

// 利用ステータスを検証し、ログイン可否を判定する。
// security_locked (永続ロック) と短期ロックは checkLockState / assertNotLocked で扱う。
async function assertLoginableStatus(user: User, email: string): Promise<void> {
  if (user.status === "pending") {
    await recordLoginFailure({ user, email, reason: "status_pending" });
    throw new DomainError("このアカウントは利用できません", { status: 403 });
  }
  // withdrawn はパスワードを確かめた後に 1 か所の判断(rejoinOrRefuse: 戻す = 登録の券 / 断る)
  // active, inactive, suspended, banned はログイン許可
  // （inactive は復帰ページへ、suspended/banned は制限ページへ誘導）
}

// 現在のロック状態を検査し、ロック中ならその旨を throw する。
// 短期ロック中・永続ロック中とも、パスワード検証より前にブロックする (カウントは増分しない)。
// 一時のロックの期限は自前の資格の行(auth_password_credentials)、永続のロックは users.status(D97)。判定の決まりは user の lockoutPolicy
async function assertNotLocked(user: User, credential: PasswordCredentialRow, email: string): Promise<void> {
  const state = userService.checkLockState({ status: user.status, lockedUntil: credential.locked_until });
  if (state.kind === "permanent_locked") {
    await recordLoginFailure({ user, email, reason: "permanent_locked" });
    throw lockedFailure(null);
  }
  if (state.kind === "short_locked") {
    await recordLoginFailure({ user, email, reason: "short_locked" });
    throw lockedFailure(state.lockedUntil);
  }
}

/**
 * ローカル認証によるログイン処理。
 */
export async function localLogin(input: unknown): Promise<LocalLoginResult> {
  // 受け取った body を検証し、形式が崩れている場合は 400 を返す。
  const parsed = LocalLoginSchema.safeParse(input);

  if (!parsed.success) {
    throw new DomainError("ログイン情報が正しくありません", { status: 400 });
  }

  // 正常にパースしたメールアドレスとパスワードを取り出す。
  const { email, password } = parsed.data;
  // IPアドレスはスキーマ外で渡される
  const ip = (input as { ip?: string })?.ip;

  // 自前のアカウント = 同じメールの行のうち自前の身元(発行元 local)を持つ行(users の古い列 provider_type は読まない、D29)
  const user = (await findLocalUserByEmail(email))?.user ?? null;

  // 該当ユーザーが存在しなければ認証失敗とする。
  // 不明 email への試行パターン検知のため targetId=unknown:<hash> で監査ログ記録。
  if (!user) {
    await recordLoginFailure({ user: null, email, reason: "user_not_found" });
    throw loginFailure("account_not_found");
  }

  // 自前の身元(auth_identities の発行元 "local")とパスワードの資格(auth_password_credentials)。users の古い列は読まない(02-6、D29)。
  // 身元か資格が無い(外部ログインだけの人・埋め戻しの前)= 自前のアカウントが無いのと同じ 401 account_not_found(D78 D82)
  const local = await localCredentialOf(user.id);
  const credential = local?.credential;
  if (!local || !credential) {
    await recordLoginFailure({ user, email, reason: "user_not_found" });
    throw loginFailure("account_not_found");
  }

  // 権限・ロック状態・ステータスのチェックを先に行い、以降の処理を早期に中断する。
  // ロック検査はパスワード検証より先に置き、短期ロック中の試行を即ブロックする
  // (カウントを増分しないことで攻撃者が永続ロックへの到達を意図的に早められないようにする)。
  await assertOwnPasswordRole(user, email);
  await assertNotLocked(user, credential, email);
  await assertLoginableStatus(user, email);

  // ハッシュ化されたパスワードと比較し、誤りがあれば同様に認証失敗。
  const passwordMatched = await verifyPassword(password, credential.hash);

  if (!passwordMatched) {
    // 個別の失敗を監査ログに記録。続いて recordFailedLogin で
    // 累積カウント増分と (閾値到達なら) ロック発動を行う。
    // 両者は意味が異なるため両方記録する (個別失敗 vs ロック遷移)。
    await recordLoginFailure({ user, email, reason: "wrong_password" });
    // 数えの元は資格の行(方針は user の lockoutPolicy: users の列と状態を書く、D29)。結果を資格の行へ写す
    const outcome = await userService.recordFailedLogin({
      id: user.id,
      status: user.status,
      failedLoginCount: credential.failed_login_count,
      lastFailedLoginAt: credential.last_failed_login_at,
    });
    await writePasswordLockState(local.identity.id, {
      failedLoginCount: outcome.failedLoginCount,
      lockedUntil: outcome.kind === "short_locked" ? outcome.lockedUntil : null,
      lastFailedLoginAt: new Date(),
    });
    if (outcome.kind === "permanent_locked") {
      // 既存全セッションの即時失効は security_locked への遷移の節目 statusChanged で auth の項目
      // (plugs/userLifecycle/sessionInvalidation.ts)が行う(recordFailedLogin の遷移の TX とコミットの後)。
      // 永続ロック通知メールを fire-and-forget で送信。
      // メール送信失敗で認証フローを止めない (失敗は warn ログのみ)。
      // 宛先は利用者(メールの経路が users.email を引く)。記録が利用者に結び付く
      if (user.email) {
        messagingService
          .sendMessage(accountLockedMessage, {
            recipient: { userId: user.id },
            vars: { occurredAt: new Date().toLocaleString("ja-JP"), ip: ip ?? "" },
          })
          .then((result) => {
            const delivery = result.deliveries.find((item) => item.channel === "email");
            if (delivery && delivery.status !== "sent") {
              console.warn("[lockout] failed to send account-locked notification", delivery.status, delivery.reason);
            }
          })
          .catch((err) => {
            console.warn("[lockout] failed to send account-locked notification", err);
          });
      }
      throw lockedFailure(null);
    }
    if (outcome.kind === "short_locked") {
      throw lockedFailure(outcome.lockedUntil);
    }
    throw loginFailure("wrong_password");
  }

  // 退会者(D63 (1)): パスワードで本人を確かめた後の 1 か所の判断。断る = 403 withdrawn_refused / 戻す = 登録の券を開いて
  // RejoinRequiredError(呼び手のルートが Cookie を置き、本登録フォームの道を返す。セッションは出さない)
  if (user.status === "withdrawn") {
    await recordLoginFailure({ user, email, reason: "status_withdrawn" });
    assertWithdrawnMayReturn();
    const { token, ticket } = await openTicket({
      email: user.email ?? email,
      entry: "login",
      identity: { issuer: LOCAL_AUTH_ISSUER, subject: local.identity.subject, received: {} },
    });
    throw new RejoinRequiredError(token, ticket.expiresAt);
  }

  // assertNotLocked を通過した時点で lockedUntil は null または過去日時。
  // 直前まで短期ロック中だった (= lockedUntil が過去にセットされていた) 場合、
  // 時間経過で実質解除されている。「unlocked_auto」として監査ログを残す。
  if (credential.locked_until) {
    await auditLogger.record({
      targetType: "user",
      targetId: user.id,
      subjectUserId: user.id,
      action: "auth.account.unlocked_auto",
      before: {
        lockedUntil: credential.locked_until.toISOString(),
        failedLoginCount: credential.failed_login_count,
      },
      after: { lockedUntil: null, failedLoginCount: 0 },
      bestEffort: true,
    });
  }

  // 最終認証日時を更新する (users のロックアウト関連カウンタも併せてクリアされる)。資格の行のロックの状態も消す
  await userService.updateLastAuthenticated(user.id, { ip });
  if (credential.failed_login_count > 0 || credential.locked_until || credential.last_failed_login_at) {
    await writePasswordLockState(local.identity.id, { failedLoginCount: 0, lockedUntil: null, lastFailedLoginAt: null });
  }

  // inactive の場合は復帰フラグを立てる
  const requiresReactivation = user.status === "inactive";

  // 今パスワードで確かめた身元を利用者に結ぶ(時刻 = 今、手段 pwd、身元 = 自前の発行者 "local" とその利用者の自前の身元の subject、
  // 身元の表 auth_identities から)。時刻は今なので失効の境目では拒まれない(ロック・状態・失敗の記録は上の分岐が済ませた)。
  // login の許可が無い = 同じ 401(D100)
  const localIdentity = local.identity;
  const identity = await bindVerifiedIdentity({
    accountId: localIdentity.subject,
    email: user.email,
    phoneNumber: user.phoneNumber,
    authTime: Math.floor(Date.now() / 1000),
    issuer: LOCAL_AUTH_ISSUER,
    method: "pwd",
  });
  if (!identity) {
    throw new DomainError("メールアドレスまたはパスワードが正しくありません", { status: 401 });
  }

  // セッションに格納する情報を組み立ててトークンを署名する(通常の maxAge)。establishSession と同じ部品
  const { sessionUser, token, expiresAt, maxAge } = await issueBoundSessionToken(identity, {
    maxAge: SESSION_DEFAULT_MAX_AGE_SECONDS,
  });

  // Firebase Storage のセキュリティルールで認証を通すためのカスタムトークンを生成する。
  // Firebase のサーバー側が未設定なら作らない(ログインの前提にしない)。設定済みで失敗したときは今まで通り失敗させる(障害を隠さない)
  const firebaseCustomToken = isFirebaseServerConfigured()
    ? await getServerAuth().createCustomToken(sessionUser.userId, { admin: getRoleCategory(user.role) === "admin" })
    : null;

  // 呼び出し元へセッション情報とユーザー情報をまとめて返す。
  return {
    user: sessionUser,
    accountId: localIdentity.subject,
    session: {
      token,
      expiresAt,
      maxAge,
    },
    requiresReactivation,
    firebaseCustomToken,
  };
}
