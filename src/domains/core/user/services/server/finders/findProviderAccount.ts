// src/domains/core/user/services/server/finders/findProviderAccount.ts
//
// 提供元のアカウントに結び付く欄(provider_type・provider_uid・role・email・phone_number)だけを読むファインダー。呼び手の TX を受ける。
// 読み手は auth の userLifecycle の項目(節目の出来事は userId しか持たないので、TX の中の書いたばかりの値をここで読む)。
// 論理削除済みの行も返す(物理削除の直前にも読む)。秘匿カラムは読まない

import { eq } from "drizzle-orm";

import type { User } from "@/domains/core/user/entities";
import { UserTable } from "@/domains/core/user/entities/drizzle";
import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";

export type UserProviderAccount = Pick<User, "providerType" | "providerUid" | "role" | "email" | "phoneNumber">;

/** id の行の提供元の欄(無ければ null) */
export async function findProviderAccount(userId: string, tx?: DbTransaction): Promise<UserProviderAccount | null> {
  const [row] = await (tx ?? db)
    .select({
      providerType: UserTable.providerType,
      providerUid: UserTable.providerUid,
      role: UserTable.role,
      email: UserTable.email,
      phoneNumber: UserTable.phoneNumber,
    })
    .from(UserTable)
    .where(eq(UserTable.id, userId))
    .limit(1);
  return (row as UserProviderAccount | undefined) ?? null;
}
