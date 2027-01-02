// src/domains/core/auth/services/server/identity/linkLoginIdentity.ts
//
// 身元つきの利用者を作る道が、作った行と同じ取引で身元の行(auth_identities)と用途 login の許可を書く部品(02-5、D29 D54 (5))。
// 使い手 = createWithIdentity(確かめた身元)・./ownCredential.ts(自前の身元)・登録の流れ・user の受け口 userProviderAccount の
// auth の項目(linkLocalAccount: 管理画面の作成)。
// - 在れば何もしない(同じ利用者の身元)。別の利用者が持つ身元は 409(connections/store.ts の linkIdentity)

import type { DbTransaction } from "@/lib/crud/server";

import { ensureLoginGrant, linkIdentity, type IdentityRow } from "../connections/store";

/** 身元を結び、用途 login の許可を足す(呼び手の取引の中で) */
export async function linkLoginIdentity(input: { userId: string; issuer: string; subject: string }, tx: DbTransaction): Promise<IdentityRow> {
  const identity = await linkIdentity(input, tx);
  await ensureLoginGrant(identity.id, tx);
  return identity;
}
