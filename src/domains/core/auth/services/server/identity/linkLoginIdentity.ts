// src/domains/core/auth/services/server/identity/linkLoginIdentity.ts
//
// 身元つきの利用者を作る道が、作った行と同じ取引で身元の行(auth_identities)と用途 login の許可を書く部品(02-5、D29 D54 (5))。
// 使い手 = createWithIdentity(提供元の身元・提供元のアカウント)・登録の流れ(仮登録・本登録)・user の受け口 userProviderAccount の
// auth の項目(管理画面の作成の settle)。古い列 provider_* は今の作り手がそのまま書く(02-6 まで、D29)。
// - 在れば何もしない(同じ利用者の身元)。別の利用者が持つ身元は 409(connections/store.ts の linkIdentity)
// - 作った提供元のアカウントの身元: 選んだ口の発行元(accountIssuer、Firebase の iss)× アカウントの id(linkAccountIdentity)
// - 自前の作り手の身元と資格は user の作り手が受け口 userProviderAccount の linkLocalAccount で渡す(auth の項目がここを呼ぶ)
// - 資格の操作が作ったアカウントの ③(linkCreatedAccount): 身元(linkAccountIdentity)+ 自前の実装のアカウントならパスワードの資格

import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";

import { selectedAccountIssuer } from "../authPort";
import { ensureLoginGrant, linkIdentity, upsertPasswordCredential, type IdentityRow } from "../connections/store";

/** 身元を結び、用途 login の許可を足す(呼び手の取引の中で) */
export async function linkLoginIdentity(input: { userId: string; issuer: string; subject: string }, tx: DbTransaction): Promise<IdentityRow> {
  const identity = await linkIdentity(input, tx);
  await ensureLoginGrant(identity.id, tx);
  return identity;
}

/**
 * 取引を持たない作り手(仮登録・本登録の user の書き手は取引を外に出さない)のための 1 回きりの取引。
 * 作った行の後に書くので、ここが失敗したら呼び手はやり直せる(在る身元は何もしない)
 */
export function linkLoginIdentityNow(input: { userId: string; issuer: string; subject: string }): Promise<IdentityRow> {
  return db.transaction((tx) => linkLoginIdentity(input, tx));
}

/** 選んだ口が作ったアカウント(id = subject)の身元を結び、login の許可を足す。口の発行元が未設定なら null */
export async function linkAccountIdentity(account: { userId: string; subject: string }, tx: DbTransaction): Promise<IdentityRow | null> {
  const issuer = selectedAccountIssuer();
  if (!issuer) return null;
  return linkLoginIdentity({ userId: account.userId, issuer, subject: account.subject }, tx);
}

/**
 * 資格の操作(credentialOps.createAccount)が作ったアカウントの ③: 身元と login の許可(linkAccountIdentity)、
 * 自前の実装のアカウント(localPasswordHash)ならパスワードの資格も同じ取引で書く。口の発行元が未設定なら null
 */
export async function linkCreatedAccount(
  account: { userId: string; accountId: string; localPasswordHash?: string },
  tx: DbTransaction,
): Promise<IdentityRow | null> {
  const identity = await linkAccountIdentity({ userId: account.userId, subject: account.accountId }, tx);
  if (identity && account.localPasswordHash) await upsertPasswordCredential(identity.id, account.localPasswordHash, tx);
  return identity;
}
