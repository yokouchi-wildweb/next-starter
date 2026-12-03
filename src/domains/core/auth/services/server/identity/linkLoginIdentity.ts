// src/domains/core/auth/services/server/identity/linkLoginIdentity.ts
//
// 身元つきの利用者を作る道が、作った行と同じ取引で身元の行(auth_identities)と用途 login の許可を書く部品(02-5、D29 D54 (5))。
// 使い手 = createWithIdentity(提供元の身元・提供元のアカウント)・登録の流れ(仮登録・本登録)・user の受け口 userProviderAccount の
// auth の項目(管理画面の作成の settle)。古い列 provider_* は今の作り手がそのまま書く(02-6 まで、D29)。
// - 在れば何もしない(同じ利用者の身元)。別の利用者が持つ身元は 409(connections/store.ts の linkIdentity)
// - 作った提供元のアカウントの身元: 選んだ口の発行元(accountIssuer、Firebase の iss)× アカウントの id(linkAccountIdentity)
// - accountIssuerOf(provider_type): 古い列の種類 → 発行元。読み手は userProviderAccount の項目の意図の無い settle の仮の道だけ
//   (自前の作り手の身元と資格は T67 で user の作り手が受け口から渡す。それまでの 1 か所)

import { LOCAL_AUTH_ISSUER } from "@/lib/authBackend/server";
import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";

import { getAuthOperations, selectedAccountIssuer } from "../authPort";
import { ensureLoginGrant, linkIdentity, type IdentityRow } from "../connections/store";
import { FIREBASE_PROVIDER_TYPES } from "./issuerReading";

const FIREBASE_TYPES: ReadonlySet<string> = new Set(FIREBASE_PROVIDER_TYPES.filter((type) => type !== "custom"));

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

/** 提供元のアカウントの発行元(local / Firebase が持つ種類)。ほかは null(身元を作らない) */
export function accountIssuerOf(providerType: string): string | null {
  if (providerType === "local") return LOCAL_AUTH_ISSUER;
  if (FIREBASE_TYPES.has(providerType)) return getAuthOperations().accountIssuer();
  return null;
}

/** 選んだ口が作ったアカウント(id = subject)の身元を結び、login の許可を足す。口の発行元が未設定なら null */
export async function linkAccountIdentity(account: { userId: string; subject: string }, tx: DbTransaction): Promise<IdentityRow | null> {
  const issuer = selectedAccountIssuer();
  if (!issuer) return null;
  return linkLoginIdentity({ userId: account.userId, issuer, subject: account.subject }, tx);
}
