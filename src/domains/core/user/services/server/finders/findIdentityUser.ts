// src/domains/core/user/services/server/finders/findIdentityUser.ts
//
// 身元の行(auth の auth_identities)の user_id から利用者の行を引くファインダー。読み手は auth だけ: findByIdentity・自前の資格の store(credentialStore)・isAppAccount
// (身元の表を読むのは auth。user は id で行を返すだけ)。呼び手の TX を受ける。
// 全部の列を返す(秘匿カラムを含む: auth が null にして持つ。HTTP に出さない)。論理削除済みも返す(退会者の再登録の規則は呼び手と作り手が見る)

import { eq } from "drizzle-orm";

import type { User } from "@/domains/core/user/entities";
import { UserTable } from "@/domains/core/user/entities/drizzle";
import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";

/** id の行(無ければ null) */
export async function findIdentityUser(userId: string, tx?: DbTransaction): Promise<User | null> {
  const [user] = await (tx ?? db).select().from(UserTable).where(eq(UserTable.id, userId)).limit(1);
  return (user as User | undefined) ?? null;
}
