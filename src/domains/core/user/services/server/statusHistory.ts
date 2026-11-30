// src/domains/core/user/services/server/statusHistory.ts

import { eq } from "drizzle-orm";

import { UserStatusHistoryTable, UserTable } from "@/domains/core/user/entities/drizzle";
import type { UserStatusTransitionTrigger } from "@/domains/core/user/entities";
import type { UserStatus } from "@/domains/core/user/types";
import type { DbTransaction } from "@/lib/crud/server";

import { runUserLifecycle } from "./lifecycle";

export type RecordStatusTransitionInput = {
  userId: string;
  /** 遷移前ステータス。新規作成（INSERT）の場合は null */
  fromStatus: UserStatus | null;
  toStatus: UserStatus;
  trigger: UserStatusTransitionTrigger;
  /**
   * 状態を書いた TX(必須: 本体の更新・履歴・節目 statusChanged を同じ TX に置く)。
   * 一番外の TX は withUserLifecycleTransaction で開いてあること(節目の afterCommit の順番待ち)
   */
  tx: DbTransaction;
};

/**
 * ユーザーステータス遷移を user_status_histories に記録し、節目 statusChanged(受け口 userLifecycle)を同じ TX で走らせる（常時オン）。
 *
 * - fromStatus === toStatus の場合は no-op（upsert 等で同一ステータスが再設定されるケース。節目も走らない）
 * - 集計用の恒久データ。保持期限つきの audit_logs とは責務が別（こちらは prune されない）
 *
 * 【重要】users.status を書き換える処理を新設・変更したら、必ず本関数の呼び出しを追加すること。
 * 既存の記録箇所: withdraw / pause / reactivate / softDelete / changeStatus(bulkChangeStatus もこれを通る) / activate /
 * setPending / restore / createAdmin / createGeneralUser / createDemoUser / createFromProvider /
 * createGuestDemoUser / lockoutPolicy(recordFailedLogin)
 */
export async function recordStatusTransition(
  input: RecordStatusTransitionInput,
): Promise<void> {
  const { userId, fromStatus, toStatus, trigger, tx } = input;

  if (fromStatus === toStatus) {
    return;
  }

  await tx.insert(UserStatusHistoryTable).values({
    userId,
    fromStatus,
    toStatus,
    trigger,
  });

  const [row] = await tx.select({ isDemo: UserTable.isDemo }).from(UserTable).where(eq(UserTable.id, userId)).limit(1);
  await runUserLifecycle(
    "statusChanged",
    { userId, isDemo: row?.isDemo === true, from: fromStatus, to: toStatus, trigger },
    tx,
  );
}
