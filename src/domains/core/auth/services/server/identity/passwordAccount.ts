// src/domains/core/auth/services/server/identity/passwordAccount.ts
//
// 選んだ口 auth の実装(Firebase など)が持つ、本人のパスワードのアカウント。パスワードを持つ人の判断はどれもこれを読む
// (再設定・ログインの断りの理由・重複の確かめの手段 password・パスワードの設定 / 変更・管理者の設定・ログインの名前のメール)。
// 提供元のアカウントを読み、メールとパスワードでログインできる物(AuthAccount.hasPassword)だけを返す。外部の提供元が
// つながっていても(Firebase の google.com など)パスワードを足したアカウントは持つ人。自前(local)の資格は localCredentialOf が読む。
// 提供元を呼ぶ: 取引の外・利用者の節目の tx の段の外で使う

import { getAuthOperations } from "../authPort";
import type { CredentialAccount } from "../credentials/ops";
import { providerAccountOf } from "./identityReads";

/** パスワードを持つ選んだ実装のアカウント(無い・パスワードの無いアカウント・自前の実装は null) */
export async function passwordAccountOf(userId: string): Promise<CredentialAccount | null> {
  const account = await providerAccountOf(userId);
  if (!account) return null;
  const held = await getAuthOperations().getAccount(account.subject);
  return held?.hasPassword ? account : null;
}
