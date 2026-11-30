// src/domains/core/userCounter/services/server/wrappers/deleteAllOfUser.ts
// 利用者のカウンタの行(累計 user_counters と日次 user_daily_counters)を全部消す。
// 利用者の物理削除の節目 hardDeleting から同じ TX で呼ぶ(どちらの表も users への FK を持たず、cascade では消えない)

import { eq } from "drizzle-orm";

import { UserDailyCounterTable } from "@/domains/core/userCounter/entities/drizzle";
import type { DbTransaction } from "@/lib/crud/server";

import { userCounterBase } from "../userCounterBase";

export async function deleteAllOfUser(userId: string, tx: DbTransaction): Promise<void> {
  await userCounterBase.bulkDeleteByQuery({ field: "user_id", op: "eq", value: userId }, tx);
  // 日次の表は base を持たない(bumpDaily が直に書く)ので同じ TX で直に消す
  await tx.delete(UserDailyCounterTable).where(eq(UserDailyCounterTable.user_id, userId));
}
