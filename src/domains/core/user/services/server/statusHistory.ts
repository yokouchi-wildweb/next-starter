// src/domains/core/user/services/server/statusHistory.ts

import { eq } from "drizzle-orm";

import { UserStatusHistoryTable, UserTable } from "@/domains/core/user/entities/drizzle";
import type { User, UserStatusTransitionTrigger } from "@/domains/core/user/entities";
import type { UserStatus } from "@/domains/core/user/types";
import type { DbTransaction } from "@/lib/crud/server";

import { runUserLifecycle } from "./lifecycle";
import { userBase } from "./userBase";

export type RecordStatusTransitionInput = {
  userId: string;
  /** 遷移前ステータス。新規作成（INSERT）の場合は null */
  fromStatus: UserStatus | null;
  toStatus: UserStatus;
  trigger: UserStatusTransitionTrigger;
  /**
   * 状態を書いた TX(必須: 本体の更新・履歴・節目 statusChanged を同じ TX に置く)。
   * 一番外の TX は withAfterCommit で開いてあること(節目の afterCommit の順番待ち)
   */
  tx: DbTransaction;
};

/**
 * ユーザーステータス遷移を user_status_histories に記録し、節目 statusChanged(受け口 userLifecycle)を同じ TX で走らせる（常時オン）。
 *
 * - fromStatus === toStatus の場合は no-op（upsert 等で同一ステータスが再設定されるケース。節目も走らない）
 * - 集計用の恒久データ。保持期限つきの audit_logs とは責務が別（こちらは prune されない）
 *
 * 退会済み(withdrawn)への遷移では、同じ TX で電話番号と確認済みの印を消す(退会・論理削除のどの道もここを通る)。番号はほかの人も、
 * 戻ってきた本人も、確かめ直して使える。凍結(banned)からの遷移では消さない: 番号が空くと、凍結された人が同じ番号で登録し直せる。
 * 監査には残さない(番号を監査の行に増やさない)。戻り値 = ここで書いた列(呼び手が返す行に重ねる)
 *
 * 【重要】users.status を書き換える処理を新設・変更したら、必ず本関数の呼び出しを追加すること。
 * 既存の記録箇所: withdraw / pause / reactivate / softDelete / changeStatus(bulkChangeStatus もこれを通る) /
 * restore / createAdmin / createGeneralUser / createDemoUser / createSignupUser /
 * createGuestDemoUser / lockForSecurity
 */
export async function recordStatusTransition(
  input: RecordStatusTransitionInput,
): Promise<Partial<Pick<User, "phoneNumber" | "phoneVerifiedAt">>> {
  const { userId, fromStatus, toStatus, trigger, tx } = input;

  if (fromStatus === toStatus) {
    return {};
  }

  await tx.insert(UserStatusHistoryTable).values({
    userId,
    fromStatus,
    toStatus,
    trigger,
  });

  const freed = toStatus === "withdrawn" && fromStatus !== "banned" ? { phoneNumber: null, phoneVerifiedAt: null } : {};
  if ("phoneNumber" in freed) {
    await tx.update(UserTable).set(freed).where(eq(UserTable.id, userId));
    userBase.invalidateRequestMemo();
  }

  const [row] = await tx.select({ isDemo: UserTable.isDemo }).from(UserTable).where(eq(UserTable.id, userId)).limit(1);
  await runUserLifecycle(
    "statusChanged",
    { userId, isDemo: row?.isDemo === true, from: fromStatus, to: toStatus, trigger },
    tx,
  );
  return freed;
}
