// src/domains/core/analytics/services/server/dauService.ts
// DAU記録サービス — UPSERT (ON CONFLICT DO NOTHING) で1日1ユーザー1レコードを保証。利用者の物理削除で本人の行を消す

import { eq } from "drizzle-orm";

import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";
import { UserDailyActivityTable } from "@/domains/core/analytics/entities/drizzle";
import { DEFAULT_TIMEZONE } from "@/domains/core/analytics/constants";
import { formatDateKeyTz } from "./utils/dateRange";

/**
 * ユーザーの日次アクティビティを記録する
 * UPSERT (ON CONFLICT DO NOTHING) により冪等。同日の重複呼び出しは無害。
 */
export async function recordDailyActivity(userId: string): Promise<void> {
  const today = formatDateKeyTz(new Date(), DEFAULT_TIMEZONE);

  await db
    .insert(UserDailyActivityTable)
    .values({
      userId,
      activityDate: today,
    })
    .onConflictDoNothing({
      target: [UserDailyActivityTable.userId, UserDailyActivityTable.activityDate],
    });
}

/**
 * 利用者の日次アクティビティの行を全部消す(利用者の物理削除の節目 hardDeleting から、同じ TX で)。
 * user_daily_activities は users への FK を持たないので、cascade では消えない
 */
export async function deleteDailyActivitiesOfUser(userId: string, tx: DbTransaction): Promise<void> {
  await tx.delete(UserDailyActivityTable).where(eq(UserDailyActivityTable.userId, userId));
}
