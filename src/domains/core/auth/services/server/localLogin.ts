// src/domains/core/auth/services/server/localLogin.ts

import { z } from "zod";

import type { SessionUser } from "@/domains/core/auth/entities/session";
import { LOCAL_AUTH_ISSUER } from "@/lib/authBackend/server";
import { hashPassword, needsRehash, verifyPassword } from "@/lib/passwordHash/server";
import { userService } from "@/domains/core/user/services/server/userService";
import { message as accountLockedMessage } from "@/domains/core/auth/plugs/messages/accountLocked";
import { messagingService } from "@/domains/core/messaging/services/server";
import { findLocalUserByEmail } from "./credentialStore";
import {
  LOGIN_LOCKED_CODE,
  type LoginFailureCode,
  type LoginLockedDetails,
} from "@/domains/core/auth/constants/loginFailure";
import { recordLoginFailure, type RecordLoginFailureInput } from "./loginAudit";
import { DomainError } from "@/lib/errors";
import { getServerAuth } from "@/lib/firebase/server";
import { SESSION_DEFAULT_MAX_AGE_SECONDS } from "@/lib/jwt";
import type { User } from "@/domains/core/user/entities";
import { getRoleCategory } from "@/domains/core/user/constants";
import { authConfig } from "@/domains/auth/config";
import { customTokenAccountsExist } from "./createFirebaseToken";
import { ownPasswordOpenFor } from "./emailPassword";
import { bindVerifiedIdentity } from "./identity";
import { replacePasswordHash } from "./connections/store";
import { findFormerUserByEmail } from "./identity/formerAccount";
import { localCredentialOf } from "./identity/identityReads";
import { assertLoginNotLimited, clearLoginFailures, countLoginFailure, type LoginAttemptSource } from "./loginLimit";
import { clearAfterSuccess, giveBackAttempt, recordShortLock, takeLoginAttempt, type TakenAttempt } from "./lockout/attempt";
import { noticeTime, notifyFirstShortLock } from "./lockout/notice";
import { formatShortLockMessage, PERMANENT_LOCK_MESSAGE } from "./lockout/policy";
import { issueBoundSessionToken } from "./session/establishSession";
import { AccountUnavailableError } from "./signup/withdrawn";

/** メール + パスワードの失敗を理由で分けた 401(D82: アカウントが無い / パスワードが違う) */
function loginFailure(code: LoginFailureCode): DomainError {
  return new DomainError(authConfig.login.texts.failures[code], { status: 401, code });
}

/**
 * ロック中の 403(D87): code account_locked と details(永続か・一時のロックの残りの分)。message は管理者のログインが
 * そのまま出す文(./lockout/policy.ts)。利用者の画面は code と details から authConfig.login.texts の文を組む(ロック中に wrong_password は出さない)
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

/** 数える失敗(アカウントが無い・使えないロールか状態・パスワード違い)を監査に残し、回数の制限に 1 回数える。ロックと制限の断りは数えない */
async function recordCountedFailure(source: LoginAttemptSource, failure: Omit<RecordLoginFailureInput, "email">): Promise<void> {
  await recordLoginFailure({ ...failure, email: source.email });
  await countLoginFailure(source);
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
   * Firebase Auth にもサインインするためのカスタムトークン(既定のアプリをセッションの写しにする。使うのは管理者のログイン useAdminLogin だけで、ほかは /api/auth/firebase-token で取り直す)。
   * Firebase のサーバー側が未設定なら null(ローカルログインは Firebase なしで完了する。CLAUDE.md BACKENDS unconfigured)
   */
  firebaseCustomToken: string | null;
};

// 自前のパスワードで入れる人か(./emailPassword.ts: 管理者はいつも、一般の利用者は口 auth が local でスイッチ userEmailPassword が入の時)を確かめ、
// ほかはログインを遮断する。違反時は監査ログを残してから throw する(理由の語は監査の語彙のため not_admin_role のまま)。
async function assertOwnPasswordRole(user: User, source: LoginAttemptSource): Promise<void> {
  if (!ownPasswordOpenFor(user.role)) {
    await recordCountedFailure(source, { user, reason: "not_admin_role" });
    throw new DomainError("このアカウントではログインできません", { status: 403 });
  }
}

// 利用ステータスを検証し、ログイン可否を判定する。
// ロック(security_locked と一時のロック)は assertNotSecurityLocked と takeLoginAttempt で扱う。
async function assertLoginableStatus(user: User, source: LoginAttemptSource): Promise<void> {
  if (user.status === "pending") {
    await recordCountedFailure(source, { user, reason: "status_pending" });
    throw new DomainError("このアカウントは利用できません", { status: 403 });
  }
  // withdrawn はパスワードを確かめた後に 1 か所の判断(rejoinOrRefuse: 戻す = 登録の券 / 断る)
  // active, inactive, suspended, banned はログイン許可
  // （inactive は復帰ページへ、suspended/banned は制限ページへ誘導）
}

// 永久のロック(users.status = security_locked。連続失敗か管理者の変更)は、だれでも管理者が解くまで断る。
async function assertNotSecurityLocked(user: User, email: string): Promise<void> {
  if (user.status !== "security_locked") return;
  await recordLoginFailure({ user, email, reason: "permanent_locked" });
  throw lockedFailure(null);
}

// 永久のロックの知らせを送りっぱなしで送る(失敗は記録だけ。認証の流れを止めない)。宛先は利用者(メールの経路が users.email を引く)
function sendAccountLocked(user: User): void {
  if (!user.email) return;
  messagingService
    .sendMessage(accountLockedMessage, {
      recipient: { userId: user.id },
      vars: { occurredAt: noticeTime(new Date()) },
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

// パスワードが違った: 個別の失敗を監査に残し、取った時に決まっていた結果(数えただけ / 一時のロック / 永久のロック)で断る。
async function rejectWrongPassword(user: User, source: LoginAttemptSource, attempt: TakenAttempt): Promise<never> {
  await recordCountedFailure(source, { user, reason: "wrong_password" });
  if (attempt.outcome === "permanent_locked") {
    // 全セッションの失効は security_locked への遷移の節目 statusChanged で auth の項目(plugs/userLifecycle/sessionInvalidation.ts)が行う
    const moved = await userService.lockForSecurity({
      userId: user.id,
      fromStatus: user.status,
      failedLoginCount: { before: attempt.countBefore, after: attempt.next.failedLoginCount },
    });
    // 移せなかった = 間に状態が変わった。資格の行には一時のロックが残っているので、その期限で断る
    if (!moved) throw lockedFailure(attempt.next.lockedUntil);
    sendAccountLocked(user);
    throw lockedFailure(null);
  }
  if (attempt.outcome === "short_locked") {
    await recordShortLock(attempt, user.id);
    await notifyFirstShortLock(user, attempt);
    throw lockedFailure(attempt.next.lockedUntil);
  }
  throw loginFailure("wrong_password");
}

// 自前のパスワードが無い: ふつうはアカウントが無いのと同じ 401。以前の土台の人(口を自前に移した後、まだ決めていない人)は
// パスワード違いと答え、画面が再設定へ案内する。資格の行が無いのでロックには触れない。
// メール + パスワードを使えない人(スイッチが切)は、再設定も断るので、アカウントが無いのと同じ答えのまま
async function rejectWithoutOwnPassword(source: LoginAttemptSource, user: User | null): Promise<never> {
  const former = await findFormerUserByEmail(source.email);
  if (former && ownPasswordOpenFor(former.role)) {
    await recordCountedFailure(source, { user: former, reason: "own_password_unset" });
    throw loginFailure("wrong_password");
  }
  await recordCountedFailure(source, { user, reason: "user_not_found" });
  throw loginFailure("account_not_found");
}

// 古い形・弱い強さのハッシュを、照合に通ったパスワードで今の形に書き換える(次のログインからは何もしない)。
// 照合の後に変わったハッシュには触らない(replacePasswordHash)。失敗してもログインは成功のまま: 次のログインでまた試す。
// 記録はエラーの名前だけ(DB のエラーの文にはハッシュが入り得る)
async function upgradePasswordHash(identityId: string, password: string, verifiedHash: string): Promise<void> {
  if (!needsRehash(verifiedHash)) return;
  try {
    await replacePasswordHash(identityId, { verifiedHash, newHash: await hashPassword(password) });
  } catch (error) {
    console.warn("[localLogin] failed to upgrade the password hash:", error instanceof Error ? error.name : "unknown");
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

  // 失敗の回数の上限(IP・サブネット・メール)。利用者を読む前に断る
  const source: LoginAttemptSource = { email, ip: ip ?? null };
  await assertLoginNotLimited(source);

  // 自前のアカウント = そのメールの行が自前の身元(発行元 local)を持つ時だけ
  const user = (await findLocalUserByEmail(email))?.user ?? null;

  // 該当ユーザーが存在しなければ認証失敗とする。
  // 不明 email への試行パターン検知のため targetId=unknown:<hash> で監査ログ記録。
  if (!user) return rejectWithoutOwnPassword(source, null);

  // 自前の身元(auth_identities の発行元 "local")とパスワードの資格(auth_password_credentials)。users の古い列は読まない(02-6、D29)。
  // 身元か資格が無い(外部ログインだけの人)= 自前のアカウントが無いのと同じ 401 account_not_found(D78 D82)
  const local = await localCredentialOf(user.id);
  if (!local?.credential) return rejectWithoutOwnPassword(source, user);

  // 権限・永久のロック・ステータスのチェックを先に行い、以降の処理を早期に中断する。
  await assertOwnPasswordRole(user, source);
  await assertNotSecurityLocked(user, email);
  await assertLoginableStatus(user, source);

  // 照らす前に 1 回分を取る(./lockout/attempt.ts)。一時のロック中は照らさず、数えず、期限も延ばさない
  const attempt = await takeLoginAttempt(local.identity.id, user.role);
  if (!attempt) {
    await recordCountedFailure(source, { user, reason: "user_not_found" });
    throw loginFailure("account_not_found");
  }
  if (attempt.kind === "locked") {
    await recordLoginFailure({ user, email, reason: "short_locked" });
    throw lockedFailure(attempt.lockedUntil);
  }

  const verifiedHash = attempt.credential.hash;
  let passwordMatched: boolean;
  try {
    passwordMatched = await verifyPassword(password, verifiedHash);
  } catch (error) {
    await giveBackAttempt(attempt);
    throw error;
  }
  if (!passwordMatched) return rejectWrongPassword(user, source, attempt);

  // 合った: 取った 1 回も含めて数とロックを消す(退会者も。消さないと正しいパスワードでロックに届く)
  await clearAfterSuccess(attempt, user.id);
  await clearLoginFailures(email);

  // 退会者(D124): ログインは断る(403 account_unavailable。券もセッションも出さず、ほかの案内も無い)。戻るのは登録の道だけ
  if (user.status === "withdrawn") {
    await recordLoginFailure({ user, email, reason: "status_withdrawn" });
    throw new AccountUnavailableError();
  }

  // 最終認証日時を更新する
  await userService.updateLastAuthenticated(user.id, { ip });

  // inactive の場合は復帰フラグを立てる
  const requiresReactivation = user.status === "inactive";

  // 今パスワードで確かめた身元を利用者に結ぶ(時刻 = 今、手段 pwd、身元 = 自前の発行者 "local" とその利用者の自前の身元の subject、
  // 身元の表 auth_identities から)。時刻は今なので失効の境目では拒まれない(ロック・状態・失敗の記録は上の分岐が済ませた)。
  // login の許可が無い = 同じ 401(D100)
  const localIdentity = local.identity;
  const identity = await bindVerifiedIdentity({
    accountId: localIdentity.subject,
    email: user.email,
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

  // 既定の Firebase アプリをセッションの写しとしてサインインさせるカスタムトークンを作る。
  // Firebase のサーバー側が未設定なら作らない(ログインの前提にしない)。設定済みで失敗したときは今まで通り失敗させる(障害を隠さない)
  const firebaseCustomToken = customTokenAccountsExist()
    ? await getServerAuth().createCustomToken(sessionUser.userId, { admin: getRoleCategory(user.role) === "admin" })
    : null;

  // ログインを断る所を全部通った後にだけ書き換える。応答の後は処理が止まり得るので待つ
  await upgradePasswordHash(localIdentity.id, password, verifiedHash);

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
