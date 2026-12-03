// src/domains/core/auth/services/server/registration.ts

import type { z } from "zod";

import { REGISTRATION_DEFAULT_ROLE } from "@/domains/core/auth/constants/registration";
import type { SignupFailureReason } from "@/domains/core/auth/constants/signupFailure";
import {
  USER_REGISTERED_STATUSES,
  hasRoleProfile,
  type UserRoleType,
} from "@/domains/core/user/constants";
import { RegistrationSchema } from "@/domains/core/auth/entities";
import type { SessionUser } from "@/domains/core/auth/entities/session";
import type { User } from "@/domains/core/user/entities";
import { userService } from "@/domains/core/user/services/server/userService";
import { registerFromAuth } from "@/domains/core/user/services/server/registration";
import { userProfileService } from "@/domains/core/userProfile/services/server/userProfileService";
import { assertRoleEnabled } from "@/domains/core/user/utils/roleHelpers";
import { DomainError } from "@/lib/errors";
import type { VerifiedCredential } from "@/lib/authBackend/server";
import { SESSION_DEFAULT_MAX_AGE_SECONDS } from "@/lib/jwt";
import { gate } from "@/featureGate";
import { couponService } from "@/domains/core/coupon/services/server/couponService";
import type { RegistrationInviteCodeResult } from "@/domains/core/auth/entities/registration";
import { INVITE_CODE_REDEEM_SCOPE } from "@/domains/core/referral/constants/inviteCodeScope";
import { recordSignupAcquisition } from "@/domains/core/userAcquisition/services/server";
import { messagingService } from "@/domains/core/messaging/services/server";
import { getAuthOperations, rethrowIfNotConfigured } from "./authPort";
import { credentialOps } from "./credentials";
import { recordSignupMarketingConsent } from "./marketingConsent";
import { runPostRegistrationMilestones } from "./postRegistrationMilestones";
import { recordSignupFailure } from "./signupAudit";
import type {
  AcquisitionExtras,
  AcquisitionTouch,
} from "@/domains/core/userAcquisition/entities/model";
import { bindVerifiedIdentity, findByIdentity, type BoundIdentity } from "./identity";
import { issueBoundSessionToken } from "./session/establishSession";

export type RegistrationInput = z.infer<typeof RegistrationSchema>;

/**
 * 流入経路（アトリビューション）情報。
 * クライアント入力ではなく、API ルートがサーバーサイドで cookie から復元して渡す。
 */
export type RegistrationAcquisitionInput = {
  touches: AcquisitionTouch[];
  extras?: AcquisitionExtras | null;
};

export type { RegistrationInviteCodeResult };

export type RegistrationResult = {
  user: User;
  sessionUser: SessionUser;
  session: {
    token: string;
    expiresAt: Date;
    maxAge: number;
  };
  inviteCode: RegistrationInviteCodeResult | null;
};

export async function register(
  input: unknown,
  ip?: string,
  acquisition?: RegistrationAcquisitionInput,
  /** 招待リンク由来の保留コード（referral 専用 cookie から API ルートが復元して渡す） */
  pendingInviteCode?: string | null,
): Promise<RegistrationResult> {
  // 失敗はどれも理由つきで audit_logs に残してから投げる(signupAudit、記録の失敗で止めない)
  const inputEmail =
    typeof input === "object" && input !== null && typeof (input as { email?: unknown }).email === "string"
      ? (input as { email: string }).email
      : null;
  const fail = async (reason: SignupFailureReason, error: unknown, user: User | null = null) => {
    await recordSignupFailure({ flow: "register", reason, email: inputEmail, user });
    return error;
  };

  const parsedResult = RegistrationSchema.safeParse(input);

  if (!parsedResult.success) {
    throw await fail("invalid_input", new DomainError("本登録の入力内容が不正です。", { status: 400 }));
  }

  const {
    providerType,
    providerUid,
    idToken,
    email,
    name,
    password,
    role: requestedRole,
    profileData,
    inviteCode,
    marketingConsent,
  } = parsedResult.data;

  // ロールの決定（指定がない場合はデフォルトを使用）
  const role = requestedRole ?? REGISTRATION_DEFAULT_ROLE;

  // ロールの有効性チェック
  try {
    assertRoleEnabled(role);
  } catch (error) {
    throw await fail("role_disabled", error);
  }

  const auth = getAuthOperations();

  let decodedToken: VerifiedCredential;
  try {
    // 口 auth で検証する(失効済み・無効化されたアカウントのトークンも拒む)。
    decodedToken = await auth.verifyCredential({ kind: "idToken", token: idToken });
  } catch (error) {
    rethrowIfNotConfigured(error);
    console.error("Failed to verify ID token in register", error);
    throw await fail("token_invalid", new DomainError("認証情報の検証に失敗しました", { status: 401 }));
  }

  if (!decodedToken.accountId) {
    throw await fail("provider_uid_missing", new DomainError("プロバイダー UID を特定できませんでした", { status: 400 }));
  }

  if (decodedToken.accountId !== providerUid) {
    throw await fail("credential_mismatch", new DomainError("認証情報が一致しません", { status: 400 }));
  }

  // email プロバイダーはトークンの email とフォームの email が一致しなければならない。
  // preRegistration と対称の検証。フォームの email が localStorage 由来で、資格情報が
  // 別アカウント（例: 退会済み旧アカウントへのログイン残留セッション）になっている場合に、
  // 旧アカウントを rejoin して email を上書きしてしまう事故を防ぐ。
  // updateUser(password) より前に置くことで旧アカウントのパスワード上書きも防ぐ。
  if (providerType === "email") {
    const emailFromToken =
      typeof decodedToken.email === "string" ? decodedToken.email.trim().toLowerCase() : null;
    const emailFromRequest = email.trim().toLowerCase();

    if (!emailFromToken || emailFromToken !== emailFromRequest) {
      throw await fail("email_mismatch", new DomainError("メールアドレスが一致しません", { status: 400 }));
    }
  }

  // 確かめた身元を仮登録の利用者に結ぶ(1 回目)。全セッション失効の境目より前に認証した Firebase のセッションからは
  // 登録もセッションも進めない(パスワードの書き換えより前。Firebase の取り消しが失敗していても止める。./identity/bindVerifiedIdentity.ts)
  let pendingIdentity: BoundIdentity | null;
  try {
    pendingIdentity = await bindVerifiedIdentity(decodedToken);
  } catch (error) {
    // 監査の対象を今まで通り利用者にするため、この時だけ読み直す
    throw await fail("session_invalidated", error, await findByIdentity({ issuer: decodedToken.issuer, subject: providerUid }));
  }

  if (!pendingIdentity) {
    throw await fail("not_pre_registered", new DomainError("仮登録が完了していません。先に仮登録を行ってください", { status: 400 }));
  }
  const existingUser = pendingIdentity.user;

  if (USER_REGISTERED_STATUSES.includes(existingUser.status)) {
    throw await fail("already_registered", new DomainError("このアカウントはすでに本登録が完了しています", { status: 409 }), existingUser);
  }

  if (providerType === "email") {
    if (!password) {
      throw await fail("password_missing", new DomainError("パスワード情報が不足しています", { status: 400 }), existingUser);
    }

    try {
      // 資格の操作の 3 段(./credentials): 意図 → 提供元 → 閉じる(提供元のパスワードは DB に見比べる値が無いので、すぐ短い書き込みで閉じる)
      const intent = await credentialOps.setPassword({
        userId: existingUser.id,
        // 相手のアカウント = 照合したトークンの身元(発行元 × 要求の providerUid = 照合済みの accountId)
        account: { issuer: decodedToken.issuer, subject: providerUid },
        password,
      });
      await credentialOps.settle(intent, { userId: existingUser.id });
    } catch (error) {
      rethrowIfNotConfigured(error);
      console.error("Failed to update the provider password in register", error);
      throw await fail("password_set_failed", new DomainError("パスワードの設定に失敗しました", { status: 500 }), existingUser);
    }
  }

  // 宣伝の同意（./marketingConsent.ts）: 有効化の前に仮登録の id で書く（activate は id を変えない）。
  // 書けなければ投げる = 有効化していないので登録はやり直せる（同意しない人が宣伝を受け取る形を残さない）
  await recordSignupMarketingConsent(existingUser.id, marketingConsent, {
    setPreference: messagingService.setMessagePreference,
  });

  // ユーザー登録処理を user ドメインに委譲
  const { user } = await registerFromAuth({
    email,
    name,
    existingUser,
    role,
    ip,
  });

  // プロフィールを持つロールの場合、プロフィールデータを保存
  if (hasRoleProfile(role as UserRoleType) && profileData) {
    await userProfileService.upsertProfile(user.id, role as UserRoleType, profileData);
  }

  // 流入経路の確定保存（recordSignupAcquisition は bestEffort 仕様のため登録をブロックしない）。
  // 流入経路の機能が閉じているときは保存しない（閉じる値。記録の opt-in とは別、L1.8）
  if (acquisition && acquisition.touches.length > 0 && gate.enabled("userAcquisition")) {
    await recordSignupAcquisition({
      userId: user.id,
      touches: acquisition.touches,
      extras: acquisition.extras,
    });
  }

  // 招待コード処理（失敗しても登録はブロックしない）
  // inviteCode の意味論:
  // - 非空: フォームの値を使用（手入力 / プリフィル値）
  // - "": プリフィルをユーザーが明示的に消した = 拒否（cookie フォールバックもしない）
  // - undefined: 未指定 → 招待リンク由来（referral 専用 cookie、last-touch 優先）へフォールバック
  const effectiveInviteCode =
    inviteCode !== undefined
      ? inviteCode || undefined
      : pendingInviteCode ?? undefined;
  // 受理するのは招待コード（type=invite）のみ。他種別（official / affiliate）は type_mismatch で不成立にする。
  // スコープ無しで消し込むと、使用回数だけ消費されて referral ハンドラーが走らず、
  // 招待報酬が両者とも恒久的に失われる（下流で実際に発生した事故）。
  let inviteCodeResult: RegistrationInviteCodeResult | null = null;
  // 招待コードの実体はクーポン。クーポン無効時はテーブルが無い場合があるため触らない
  if (
    gate.enabled("referral") &&
    gate.enabled("coupon") &&
    effectiveInviteCode
  ) {
    try {
      const redeemResult = await couponService.redeemWithEffect(
        effectiveInviteCode,
        user.id,
        { entryPoint: "registration" },
        undefined,
        { scope: INVITE_CODE_REDEEM_SCOPE },
      );
      inviteCodeResult = redeemResult.success
        ? { applied: true }
        : { applied: false, reason: redeemResult.reason };
      if (!redeemResult.success) {
        console.warn(
          `[registration] 招待コードを適用できませんでした（登録は続行）: reason=${redeemResult.reason}`,
        );
      }
    } catch (error) {
      inviteCodeResult = { applied: false, reason: "error" };
      console.warn("[registration] 招待コード処理に失敗しましたが登録は続行します:", error);
    }
  }

  // 登録後の処理（登録ボーナスなど）: milestone のトリガー user_registered を 1 回発火する。
  // 登録の守りをすべて通った後だけ。失敗しても登録はブロックしない（throw しない）
  await runPostRegistrationMilestones({
    user,
    role,
    providerType,
    inviteCode: inviteCodeResult,
  });

  // 本登録の後の利用者に結び直して(2 回目、利用者を差し替える道具は無い)トークンを署名する(通常の maxAge)。
  // 運ぶ値 = 照合した ID トークンの時刻・手段・身元
  const sessionIdentity = await bindVerifiedIdentity(decodedToken);
  if (!sessionIdentity) {
    throw new DomainError("ユーザー情報が見つかりません", { status: 404 });
  }
  const { sessionUser, token, expiresAt, maxAge } = await issueBoundSessionToken(sessionIdentity, {
    maxAge: SESSION_DEFAULT_MAX_AGE_SECONDS,
  });

  return {
    user,
    sessionUser,
    session: {
      token,
      expiresAt,
      maxAge,
    },
    inviteCode: inviteCodeResult,
  };
}

