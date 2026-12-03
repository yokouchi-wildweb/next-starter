// src/domains/core/user/services/server/finders/findLoginNameValues.ts
//
// ログインの名前になりうる欄(email・phone_number)と role だけを読むファインダー。呼び手の TX を受ける。
// 読み手は auth の資格の照合(reconcile: 提供元のログインの名前を DB の値に合わせる)。
// 論理削除済みの行も返す。秘匿カラムと古い列 provider_type・provider_uid は読まない(アカウントは auth の身元の表、D29)

import { eq } from "drizzle-orm";

import type { User } from "@/domains/core/user/entities";
import { UserTable } from "@/domains/core/user/entities/drizzle";
import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";

export type UserLoginNameValues = Pick<User, "role" | "email" | "phoneNumber">;

/** id の行のログインの名前の欄(無ければ null) */
export async function findLoginNameValues(userId: string, tx?: DbTransaction): Promise<UserLoginNameValues | null> {
  const [row] = await (tx ?? db)
    .select({ role: UserTable.role, email: UserTable.email, phoneNumber: UserTable.phoneNumber })
    .from(UserTable)
    .where(eq(UserTable.id, userId))
    .limit(1);
  return row ?? null;
}
