// src/domains/core/auth/services/server/passwordIdToken.ts
//
// 選んだ実装の ID トークンを「メール + パスワードで入った証明」として受ける 1 か所(D159)。
// 口 auth の照合(verifyCredential)は手段を選ばずに通すので、パスワードの証明が要る所はここを通る:
// ログイン(./firebaseSession.ts)・本人のパスワードの変更(./account/index.ts)。
// 手段が pwd でない物(sms・link・oauth・token)と分からない物(null)は、照合の拒否と同じ AuthCredentialRejectedError。
// 電話番号の確認は電話の証明を受けるので、ここを通らない(phoneVerification の verifyPhoneOtp)

import { AuthCredentialRejectedError, type VerifiedCredential } from "@/lib/authBackend/server";

import { getAuthOperations } from "./authPort";

/** パスワードで入った証明だけを通す。ほかの手段・分からない手段は AuthCredentialRejectedError(未設定・通信の誤りはそのまま投げる) */
export async function verifyPasswordIdToken(token: string): Promise<VerifiedCredential> {
  const verified = await getAuthOperations().verifyCredential({ kind: "idToken", token });
  if (verified.method !== "pwd") {
    throw new AuthCredentialRejectedError({ cause: new Error(`sign-in method is not pwd: ${verified.method ?? "unknown"}`) });
  }
  return verified;
}

/** verifyPasswordIdToken と同じ。通らなければ(どの誤りでも)null */
export async function passwordIdTokenOrNull(token: string): Promise<VerifiedCredential | null> {
  try {
    return await verifyPasswordIdToken(token);
  } catch {
    return null;
  }
}
