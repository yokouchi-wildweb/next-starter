// src/domains/core/auth/services/server/identity/emailAccount.ts
//
// 選んだ口 auth の実装(Firebase など)が持つ、メールとパスワードのアカウント(旧 provider_type "email")。
// 身元の表だけでは Firebase の外部ログインで作られたアカウント(Firebase の google.com など)と分けられないので、提供元のアカウントを読み、
// 外部の提供元がつながっていないアカウントだけを返す(Firebase の providerData の password・phone は外部の提供元に数えない)。
// 提供元を呼ぶ: 取引の外・利用者の節目の tx の段の外で使う

import { getAuthOperations } from "../authPort";
import type { CredentialAccount } from "../credentials/ops";
import { providerAccountOf } from "./identityReads";

/** メールとパスワードのアカウント(無い・外部ログインのアカウント・自前の実装は null) */
export async function emailAccountOf(userId: string): Promise<CredentialAccount | null> {
  const account = await providerAccountOf(userId);
  if (!account) return null;
  const held = await getAuthOperations().getAccount(account.subject);
  return held && held.linkedProviders.length === 0 ? account : null;
}
