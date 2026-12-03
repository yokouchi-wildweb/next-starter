// src/domains/core/user/services/server/finders/findByProviderUid.ts
//
// provider_uid と、その身元に当たりうる provider_type の並びで利用者を 1 人引くファインダー(今の列の上の身元の引き方)。
// 読み手は auth の資格の意図の照らし合わせ(credentials/reconcile.ts)だけ。ログインの道は 02-5 で身元の表(auth_identities)へ移った
// (auth の findByIdentity → ./findIdentityUser.ts)。列と一緒に消える(02-10)。
// 全部の列を返す(秘匿カラムを含む: auth が null にして持つ。HTTP に出さない)

import { and, eq, inArray } from "drizzle-orm";

import type { User } from "@/domains/core/user/entities";
import { UserTable } from "@/domains/core/user/entities/drizzle";
import type { UserProviderType } from "@/domains/core/user/types";
import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";

/** provider_type が並びのどれかで provider_uid が一致する行(無ければ null。並びが空なら引かずに null) */
export async function findByProviderUid(
  providerTypes: readonly UserProviderType[],
  providerUid: string,
  tx?: DbTransaction,
): Promise<User | null> {
  if (providerTypes.length === 0) return null;
  const [user] = await (tx ?? db)
    .select()
    .from(UserTable)
    .where(and(inArray(UserTable.providerType, [...providerTypes]), eq(UserTable.providerUid, providerUid)))
    .limit(1);
  return (user as User | undefined) ?? null;
}
