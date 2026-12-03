// src/domains/core/phoneVerification/services/server/verifyPhoneOtp.ts

import {
  PhoneVerificationSchema,
  type PhoneVerificationInput,
} from "@/domains/core/phoneVerification/entities/phoneVerification";
import { updatePhoneVerified } from "@/domains/core/user/services/server/phoneVerification";
import { userService } from "@/domains/core/user/services/server/userService";
import { getAuthOperations } from "@/domains/auth/services/server/authPort";
import { getSessionCarried } from "@/domains/auth/services/server/session/getSessionUser";
import { identityFor } from "@/domains/auth/services/server/identity";
import { DomainError } from "@/lib/errors";

import { isOwnProviderAccount } from "./ownProviderAccount";

export type VerifyPhoneOtpParams = {
  userId: string;
  input: unknown;
};

export type VerifyPhoneOtpResult = {
  phoneNumber: string;
  phoneVerifiedAt: Date;
};

/**
 * 電話番号OTP検証を実行し、ユーザーの電話番号認証を完了する。
 *
 * 1. 入力値のバリデーション
 * 2. 認証の口で ID トークンを照合（電話番号認証後に発行されたトークン。失効・無効化も拒む）
 * 3. 証明がログイン中の利用者自身のアカウントのものか(違えば 403。判定は ownProviderAccount.ts)
 * 4. トークンの電話番号と入力値の一致確認
 * 5. DBへの電話番号保存
 */
export async function verifyPhoneOtp({
  userId,
  input,
}: VerifyPhoneOtpParams): Promise<VerifyPhoneOtpResult> {
  const parsedResult = PhoneVerificationSchema.safeParse(input);

  if (!parsedResult.success) {
    throw new DomainError("入力内容が不正です", { status: 400 });
  }

  const { phoneNumber, idToken } = parsedResult.data;

  let verified;
  try {
    // 照合は失効・無効化されたアカウントのトークンも拒む。
    // 照合の拒否に限らず(未設定・通信の障害・扱わない実装も)すべて 401 にする: 今の応答を変えない(auth.errorMapping)
    verified = await getAuthOperations().verifyCredential({ kind: "idToken", token: idToken });
  } catch (error) {
    console.error("Failed to verify ID token in verifyPhoneOtp", error);
    throw new DomainError("認証情報の検証に失敗しました", { status: 401 });
  }

  // 他人のアカウントで確かめた電話番号を自分の番号にさせない(提供元のアカウントがセッションの利用者のものか)
  // 証明の発行元でのその利用者の身元は auth の身元の表から(users.provider_uid は読まない、02-6)
  const [carried, user, accountIdentity] = await Promise.all([
    getSessionCarried(),
    userService.get(userId),
    identityFor(userId, verified.issuer),
  ]);
  if (
    !user ||
    !isOwnProviderAccount({
      verified,
      userId,
      accountIdentity: accountIdentity ? { issuer: accountIdentity.issuer, subject: accountIdentity.subject } : null,
      identity: carried?.identity ?? null,
    })
  ) {
    throw new DomainError("この電話番号の認証はログイン中のアカウントのものではありません", { status: 403 });
  }

  // 電話番号の認証の後に発行されたトークンなら、照合結果に電話番号が載る
  const tokenPhoneNumber = verified.phoneNumber;

  if (!tokenPhoneNumber) {
    throw new DomainError("電話番号の認証情報が見つかりません", { status: 400 });
  }

  // 入力された電話番号とトークンの電話番号が一致することを確認
  if (tokenPhoneNumber !== phoneNumber) {
    throw new DomainError("電話番号が一致しません", { status: 400 });
  }

  // userドメインに処理を委譲してDBを更新
  const result = await updatePhoneVerified({
    userId,
    phoneNumber,
  });

  return result;
}
