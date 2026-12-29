// 個別の報酬を配布する

import { db } from "@/lib/drizzle";
import { ReferralRewardTable } from "../../../entities/drizzle";
import type { ReferralReward } from "../../../entities/model";
import type { Referral } from "@/domains/core/referral/entities/model";
import { getRewardDefinition } from "../../../utils/rewardDefinitionLookup";
import { getRewardHandler } from "../rewardHandlerRegistry";
import { markUserDirty } from "@/lib/userDirty/server";
import { userService } from "@/domains/core/user/services/server/userService";
import type { TransactionClient } from "@/lib/drizzle";
import { eq, and } from "drizzle-orm";
import { sql } from "drizzle-orm";

/**
 * 報酬配布結果
 */
export type FulfillResult =
  | { success: true; reward: ReferralReward }
  | { success: false; reason: "already_fulfilled" | "already_skipped" | "no_handler" | "no_definition" | "handler_error"; error?: unknown }
  /** 受け取り手に付けない(退会・削除・永久追放、userService.grantBlockOf)。行は skipped で残り、ハンドラーは呼ばない(付与も知らせも無い) */
  | { success: false; reason: "recipient_blocked"; reward: ReferralReward };

/**
 * 指定した reward_key の報酬を配布する
 *
 * - 既に fulfilled の場合はスキップ（冪等性）。skipped の行も二度と付けない(付け直しの仕組みは無い、D390)
 * - 受け取り手が付けない相手(退会・削除・永久追放)なら skipped の行に理由を残し、ハンドラーを呼ばない(付与も知らせも無い)
 * - ハンドラー未登録の場合は pending のまま作成（下流で後から処理可能）
 * - ハンドラーが登録されている場合は実行し、fulfilled に更新
 *
 * @param rewardKey 報酬キー
 * @param referral 紹介レコード
 * @param context トリガーイベントのコンテキスト情報（オプション）
 * @param tx トランザクション（オプション）
 */
export async function fulfillReward(
  rewardKey: string,
  referral: Referral,
  context?: Record<string, unknown>,
  tx?: TransactionClient,
): Promise<FulfillResult> {
  const definition = getRewardDefinition(rewardKey);
  if (!definition) {
    return { success: false, reason: "no_definition" };
  }

  const executor = tx ?? db;

  // 受取人を決定
  const recipientUserId =
    definition.recipientRole === "inviter"
      ? referral.inviter_user_id
      : referral.invitee_user_id;

  // 既存チェック
  const existing = await executor
    .select()
    .from(ReferralRewardTable)
    .where(
      and(
        eq(ReferralRewardTable.referral_id, referral.id),
        eq(ReferralRewardTable.reward_key, rewardKey),
      )
    )
    .limit(1);

  if (existing.length > 0) {
    const row = existing[0] as ReferralReward;
    if (row.status === "fulfilled") {
      return { success: false, reason: "already_fulfilled" };
    }
    if (row.status === "skipped") {
      return { success: false, reason: "already_skipped" };
    }
  }

  // 受け取り手の状態(user の公開の読み)。付けない相手なら skipped の行に理由を残して終わる
  const skipReason = await userService.grantBlockOf(recipientUserId, tx);
  if (skipReason) {
    const values = { status: "skipped" as const, metadata: { skipReason }, updatedAt: sql`now()` };
    const [reward] =
      existing.length > 0
        ? await executor
            .update(ReferralRewardTable)
            .set(values)
            .where(eq(ReferralRewardTable.id, (existing[0] as ReferralReward).id))
            .returning()
        : await executor
            .insert(ReferralRewardTable)
            .values({ referral_id: referral.id, reward_key: rewardKey, recipient_user_id: recipientUserId, status: "skipped", metadata: { skipReason } })
            .returning();
    return { success: false, reason: "recipient_blocked", reward: reward as ReferralReward };
  }

  // ハンドラー取得
  const handler = getRewardHandler(rewardKey);

  if (!handler) {
    // ハンドラー未登録 → pending で作成のみ（下流で後から処理可能）
    if (existing.length === 0) {
      const [created] = await executor
        .insert(ReferralRewardTable)
        .values({
          referral_id: referral.id,
          reward_key: rewardKey,
          recipient_user_id: recipientUserId,
          status: "pending",
        })
        .returning();
      return { success: true, reward: created as ReferralReward };
    }
    return { success: false, reason: "no_handler" };
  }

  // ハンドラー実行
  try {
    const metadata = await handler({ referral, rewardKey, recipientUserId, context, tx });

    // ハンドラー成功＝報酬が fulfilled 確定。受領者（招待した側 or 被招待者）を
    // 外側TXのコミット後の再計算対象として回収する。markUserDirty は ALS 内 Set への
    // push のみで TX には乗らない。flush（再計算等）は routeFactory がコミット後に実行する。
    markUserDirty(recipientUserId);

    if (existing.length > 0) {
      // 既存レコードを fulfilled に更新
      const [updated] = await executor
        .update(ReferralRewardTable)
        .set({
          status: "fulfilled",
          fulfilled_at: sql`now()`,
          metadata,
          updatedAt: sql`now()`,
        })
        .where(eq(ReferralRewardTable.id, (existing[0] as ReferralReward).id))
        .returning();
      return { success: true, reward: updated as ReferralReward };
    }

    // 新規作成（fulfilled）
    const [created] = await executor
      .insert(ReferralRewardTable)
      .values({
        referral_id: referral.id,
        reward_key: rewardKey,
        recipient_user_id: recipientUserId,
        status: "fulfilled",
        fulfilled_at: sql`now()`,
        metadata,
      })
      .returning();
    return { success: true, reward: created as ReferralReward };
  } catch (error) {
    // ハンドラーエラー → failed で記録
    if (existing.length > 0) {
      await executor
        .update(ReferralRewardTable)
        .set({
          status: "failed",
          metadata: { error: String(error) },
          updatedAt: sql`now()`,
        })
        .where(eq(ReferralRewardTable.id, (existing[0] as ReferralReward).id));
    } else {
      await executor
        .insert(ReferralRewardTable)
        .values({
          referral_id: referral.id,
          reward_key: rewardKey,
          recipient_user_id: recipientUserId,
          status: "failed",
          metadata: { error: String(error) },
        });
    }
    return { success: false, reason: "handler_error", error };
  }
}
