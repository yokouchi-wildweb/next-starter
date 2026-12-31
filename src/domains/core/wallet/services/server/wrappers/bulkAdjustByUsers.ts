// src/domains/core/wallet/services/server/wrappers/bulkAdjustByUsers.ts

import type { Wallet } from "@/domains/core/wallet/entities";
import { WalletTable } from "@/domains/core/wallet/entities/drizzle";
import { WalletHistoryTable } from "@/domains/core/walletHistory/entities/drizzle";
import type { WalletHistoryMeta } from "@/domains/core/walletHistory/types/meta";
import type { WalletTypeValue } from "@/domains/core/wallet/types/walletField";
import type { WalletHistoryChangeMethodValue, WalletHistorySourceTypeValue } from "@/domains/core/walletHistory/types/walletHistoryField";
import type { ReasonCategory } from "@/domains/walletHistory/config";
import type { ChunkResult } from "@/domains/batchJob/types";
import { auditLogger } from "@/domains/core/auditLog/services/server";
import {
  consumeLotsFifoBulk,
  grantLotsBulk,
  rebaselineLotsBulk,
} from "@/domains/core/wallet/services/server/lots/lotAccounting";
import { normalizeAmount, sanitizeMeta, resolveRequestBatchId } from "./utils";
import type { TransactionClient } from "@/lib/drizzle";
import { and, eq, inArray, sql } from "drizzle-orm";
import { resolveWalletReason } from "./reasonKey";
import { raiseWalletBalanceChanged } from "@/domains/core/wallet/services/server/scenes/balanceChanged";

/** ウォレット系 audit retention（コンプライアンス対応で 2 年） */
const WALLET_AUDIT_RETENTION_DAYS = 730;

/** metadata 肥大化を避けるため、サンプル ID は先頭 N 件のみ格納する */
const SAMPLE_USER_IDS_CAP = 20;

export type BulkAdjustByUsersParams = {
  walletType: WalletTypeValue;
  changeMethod: WalletHistoryChangeMethodValue;
  amount: number;
  sourceType: WalletHistorySourceTypeValue;
  requestBatchId?: string | null;
  reason?: string | null;
  reasonCategory?: ReasonCategory;
  /** 付与の種類(walletHistory/reasonKeys の key)。渡すと区分は種類から決まる */
  reasonKey?: string | null;
  meta?: Record<string, unknown>;
};

/**
 * 指定されたユーザーIDリストに対してウォレット残高を一括調整する。
 * バッチジョブの processChunk ハンドラから呼ばれることを想定。
 * txは呼び出し元が管理する。
 */
export async function bulkAdjustByUsers(
  tx: TransactionClient,
  userIds: string[],
  params: BulkAdjustByUsersParams,
): Promise<ChunkResult> {
  const amount =
    params.changeMethod === "SET"
      ? normalizeAmount(params.amount, { allowZero: true })
      : normalizeAmount(params.amount);

  const requestBatchId = resolveRequestBatchId(params.requestBatchId);
  const meta = sanitizeMeta(params.meta);
  const { reasonCategory, reasonKey } = resolveWalletReason(params);

  // 1. 既存ウォレットを一括取得
  const existingWallets = await tx
    .select()
    .from(WalletTable)
    .where(and(eq(WalletTable.type, params.walletType), inArray(WalletTable.user_id, userIds)));

  const existingUserIds = new Set(existingWallets.map((w) => w.user_id));

  // 2. 未作成ユーザーのウォレットを一括INSERT (ON CONFLICT DO NOTHING)
  const missingUserIds = userIds.filter((uid) => !existingUserIds.has(uid));
  if (missingUserIds.length > 0) {
    await tx
      .insert(WalletTable)
      .values(missingUserIds.map((uid) => ({ user_id: uid, type: params.walletType })))
      .onConflictDoNothing();
  }

  // 3. 全ウォレットを SELECT FOR UPDATE でロック
  const lockedWallets = await tx
    .select()
    .from(WalletTable)
    .where(and(eq(WalletTable.type, params.walletType), inArray(WalletTable.user_id, userIds)))
    .for("update");

  // userId → wallet のマップ
  const walletByUserId = new Map(lockedWallets.map((w) => [w.user_id, w]));

  // 4. classifyWallets で成功/スキップ分類
  const succeeded: string[] = [];
  const failed: { itemKey: string; error: string }[] = [];
  const skipped: { itemKey: string; reason: string }[] = [];
  const toUpdate: Array<Wallet & { nextBalance: number; nextLockedBalance: number }> = [];

  for (const userId of userIds) {
    const wallet = walletByUserId.get(userId);
    if (!wallet) {
      failed.push({ itemKey: userId, error: "ウォレットの取得に失敗しました" });
      continue;
    }

    let nextBalance = wallet.balance;
    let nextLockedBalance = wallet.locked_balance;

    if (params.changeMethod === "SET") {
      nextBalance = amount;
      if (nextLockedBalance > nextBalance) {
        nextLockedBalance = nextBalance;
      }
    } else if (params.changeMethod === "INCREMENT") {
      nextBalance += amount;
    } else if (params.changeMethod === "DECREMENT") {
      const available = wallet.balance - wallet.locked_balance;
      if (available < amount) {
        skipped.push({ itemKey: userId, reason: "残高不足" });
        continue;
      }
      nextBalance -= amount;
    }

    // 変更なし
    if (nextBalance === wallet.balance && nextLockedBalance === wallet.locked_balance) {
      skipped.push({ itemKey: userId, reason: "変更なし" });
      continue;
    }

    toUpdate.push({ ...(wallet as Wallet), nextBalance, nextLockedBalance });
    succeeded.push(userId);
  }

  // 5. バルク UPDATE (balance)
  if (toUpdate.length > 0) {
    const walletIds = toUpdate.map((w) => w.id);

    if (params.changeMethod === "SET") {
      await tx
        .update(WalletTable)
        .set({
          balance: amount,
          locked_balance: sql`LEAST(${WalletTable.locked_balance}, ${amount})`,
          updatedAt: new Date(),
        })
        .where(inArray(WalletTable.id, walletIds));
    } else if (params.changeMethod === "INCREMENT") {
      await tx
        .update(WalletTable)
        .set({
          balance: sql`${WalletTable.balance} + ${amount}`,
          updatedAt: new Date(),
        })
        .where(inArray(WalletTable.id, walletIds));
    } else if (params.changeMethod === "DECREMENT") {
      await tx
        .update(WalletTable)
        .set({
          balance: sql`${WalletTable.balance} - ${amount}`,
          updatedAt: new Date(),
        })
        .where(inArray(WalletTable.id, walletIds));
    }

    // ロット会計: 有効期限が有効な walletType のみ内部で処理される（無効なら no-op）
    if (params.changeMethod === "SET") {
      await rebaselineLotsBulk(tx, { walletIds, walletType: params.walletType, newBalance: amount });
    } else if (params.changeMethod === "INCREMENT") {
      await grantLotsBulk(tx, { walletIds, walletType: params.walletType, amount });
    } else if (params.changeMethod === "DECREMENT") {
      await consumeLotsFifoBulk(tx, { walletIds, walletType: params.walletType, amount });
    }

    // 6. バルク INSERT (wallet_history, 共通のrequest_batch_id)
    const historyValues = toUpdate.map((w) => ({
      user_id: w.user_id,
      type: params.walletType,
      change_method: params.changeMethod as "INCREMENT" | "DECREMENT" | "SET",
      points_delta: params.changeMethod === "SET" ? w.nextBalance : amount,
      balance_before: w.balance,
      balance_after: w.nextBalance,
      source_type: params.sourceType as "user_action" | "admin_action" | "system",
      request_batch_id: requestBatchId,
      reason: params.reason ?? null,
      reason_category: reasonCategory,
      reason_key: reasonKey,
      meta: (meta ?? {}) as Record<string, unknown>,
    }));

    await tx.insert(WalletHistoryTable).values(historyValues);

    // 場面『残高の変更』(同じ tx、変わった全員の並びで 1 回)
    await raiseWalletBalanceChanged(tx, {
      walletType: params.walletType,
      changeMethod: params.changeMethod,
      amount,
      sourceType: params.sourceType,
      reason: params.reason ?? null,
      reasonCategory,
      reasonKey,
      requestBatchId,
      changes: toUpdate.map((w) => ({ userId: w.user_id, walletId: w.id, balanceBefore: w.balance, balanceAfter: w.nextBalance })),
    });
  }

  // 7. 「介入」ログ: チャンク単位で 1 行集約 audit。
  // requestBatchId をジョブ側で共通化すれば、複数チャンクの audit を batch_id で横串検索できる。
  // tx は必須引数なので strict（既定）で記録 → audit 失敗時は呼び出し元 tx ごと rollback。
  await auditLogger.record({
    targetType: "wallet",
    targetId: requestBatchId,
    action: "wallet.balance.bulk_adjusted_by_users",
    metadata: {
      walletType: params.walletType,
      changeMethod: params.changeMethod,
      amount,
      sourceType: params.sourceType,
      succeededCount: succeeded.length,
      failedCount: failed.length,
      skippedCount: skipped.length,
      sampleSucceededUserIds: succeeded.slice(0, SAMPLE_USER_IDS_CAP),
      reasonCategory,
      reasonKey,
      requestMeta: meta,
    },
    reason: params.reason ?? null,
    retentionDays: WALLET_AUDIT_RETENTION_DAYS,
    tx,
  });

  // 8. ChunkResult 返却
  return { succeeded, failed, skipped };
}
