// src/domains/core/user/services/server/finders/lockUserRow.ts
//
// 利用者の行の鍵を呼び手の TX の終わりまで取る(FOR UPDATE)。利用者 1 人に 1 つだけの物を、読んでから書く呼び手が使う(auth の自前の資格)。
// 鍵の順は users が先: ほかの行に触る前に呼ぶ(後から取ると、users を先に書く取引と待ち合って止まる)

import { and, eq, isNull } from "drizzle-orm";

import { UserTable } from "@/domains/core/user/entities/drizzle";
import type { DbTransaction } from "@/lib/crud/server";

/** 鍵を取れたら true。行が無い・論理削除済みなら false */
export async function lockUserRow(userId: string, tx: DbTransaction): Promise<boolean> {
  const rows = await tx
    .select({ id: UserTable.id })
    .from(UserTable)
    .where(and(eq(UserTable.id, userId), isNull(UserTable.deletedAt)))
    .for("update");
  return rows.length > 0;
}
