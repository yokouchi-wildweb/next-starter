// src/domains/core/wallet/services/server/wrappers/bulkAdjustByType.ts

import type { Wallet } from "@/domains/core/wallet/entities";
import { WalletTable } from "@/domains/core/wallet/entities/drizzle";
import { UserTable } from "@/domains/core/user/entities/drizzle";
import { WalletHistoryTable } from "@/domains/core/walletHistory/entities/drizzle";
import type {
  BulkAdjustByTypeParams,
  BulkAdjustByTypeResult,
} from "@/domains/core/wallet/services/types";
import type { WalletHistoryMeta } from "@/domains/core/walletHistory/types/meta";
import { auditLogger } from "@/domains/core/auditLog/services/server";
import {
  consumeLotsFifoBulk,
  grantLotsBulk,
  rebaselineLotsBulk,
} from "@/domains/core/wallet/services/server/lots/lotAccounting";
import type { WalletTypeValue } from "@/domains/core/wallet/types/walletField";
import { normalizeAmount, resolveRequestBatchId, sanitizeMeta } from "./utils";
import { type TransactionClient } from "./utils";
import { db } from "@/lib/drizzle";
import { eq, and, sql, gt, inArray } from "drizzle-orm";
import { resolveWalletReason, toHistoryReason, type ResolvedWalletReason } from "./reasonKey";
import { raiseWalletBalanceChanged } from "@/domains/core/wallet/services/server/scenes/balanceChanged";

/** バッチサイズ: 1回のトランザクションで処理するウォレット数 */
const BATCH_SIZE = 1000;

/** ウォレット系 audit retention（コンプライアンス対応で 2 年）*/
const WALLET_AUDIT_RETENTION_DAYS = 730;

/**
 * 特定の通貨種別に対し、全ユーザーのウォレット残高を一括操作する
 *
 * - SET: balance を指定値に設定（locked_balance が超過する場合は locked_balance も調整）
 * - INCREMENT: balance に加算
 * - DECREMENT: 利用可能残高（balance - locked_balance）が不足するウォレットはスキップ
 *
 * パフォーマンス:
 * - BATCH_SIZE 件ずつ独立したトランザクションで処理（メモリ・ロック範囲を制限）
 * - id カーソルベースのページネーションで全件を走査
 * - 全変更に対して共通の requestBatchId で履歴を記録
 */
export async function bulkAdjustByType(
  params: BulkAdjustByTypeParams,
  tx?: TransactionClient,
): Promise<BulkAdjustByTypeResult> {
  const amount =
    params.changeMethod === "SET"
      ? normalizeAmount(params.amount, { allowZero: true })
      : normalizeAmount(params.amount);

  const requestBatchId = resolveRequestBatchId(params.requestBatchId);
  const meta = sanitizeMeta(params.meta);
  const reason = resolveWalletReason(params);

  let result: BulkAdjustByTypeResult;

  // 外部トランザクションが渡された場合はバッチ分割せず単一トランザクションで処理
  if (tx) {
    result = await executeSingleBatch(tx, params, amount, requestBatchId, reason, meta);
  } else {
    // バッチ分割処理: 各バッチが独立したトランザクション
    let totalAffected = 0;
    let totalSkipped = 0;
    let cursor: string | null = null;

    while (true) {
      const batchResult = await db.transaction(async (trx) => {
        const wallets = await selectBatch(trx, params, cursor, BATCH_SIZE);

        if (wallets.length === 0) {
          return { affected: 0, skipped: 0, lastId: null, hasMore: false };
        }

        const lastId = wallets[wallets.length - 1]!.id;
        const { toUpdate, skipped } = classifyWallets(wallets, params.changeMethod, amount);

        if (toUpdate.length > 0) {
          await executeBalanceUpdate(trx, toUpdate, params.walletType, params.changeMethod, amount);
          await insertHistoryRecords(trx, toUpdate, params, amount, requestBatchId, reason, meta);
        }

        return {
          affected: toUpdate.length,
          skipped: skipped.length,
          lastId,
          hasMore: wallets.length === BATCH_SIZE,
        };
      });

      totalAffected += batchResult.affected;
      totalSkipped += batchResult.skipped;

      if (!batchResult.hasMore || batchResult.lastId === null) {
        break;
      }
      cursor = batchResult.lastId;
    }

    result = { affectedCount: totalAffected, skippedCount: totalSkipped, requestBatchId };
  }

  // 「介入」ログ: 一括残高調整を 1 行集約で audit に残す。
  // 外部 tx に乗っている場合は同一 tx 内で記録（strict）→ audit 失敗で全体 rollback。
  // 内部分割 tx で既に commit 済みのケースでは bestEffort で dead-letter フォールバック
  // （財務処理は既に確定しているため監査だけ強制 rollback は不可）。
  await auditLogger.record({
    targetType: "wallet",
    targetId: requestBatchId,
    action: "wallet.balance.bulk_adjusted_by_type",
    metadata: {
      walletType: params.walletType,
      role: params.role ?? null,
      changeMethod: params.changeMethod,
      amount,
      sourceType: params.sourceType,
      affectedCount: result.affectedCount,
      skippedCount: result.skippedCount,
      reasonCategory: reason.reasonCategory,
      reasonKey: reason.reasonKey,
      requestMeta: meta,
    },
    reason: params.reason ?? null,
    retentionDays: WALLET_AUDIT_RETENTION_DAYS,
    tx,
    bestEffort: !tx,
  });

  return result;
}

// --- 内部関数 ---

type WalletWithNext = Wallet & { nextBalance: number; nextLockedBalance: number };

/** 外部トランザクション指定時: バッチ分割せず単一実行 */
async function executeSingleBatch(
  tx: TransactionClient,
  params: BulkAdjustByTypeParams,
  amount: number,
  requestBatchId: string,
  reason: ResolvedWalletReason,
  meta: WalletHistoryMeta | null,
): Promise<BulkAdjustByTypeResult> {
  let totalAffected = 0;
  let totalSkipped = 0;
  let cursor: string | null = null;

  while (true) {
    const wallets = await selectBatch(tx, params, cursor, BATCH_SIZE);
    if (wallets.length === 0) break;

    const lastId = wallets[wallets.length - 1]!.id;
    const { toUpdate, skipped } = classifyWallets(wallets, params.changeMethod, amount);

    if (toUpdate.length > 0) {
      await executeBalanceUpdate(tx, toUpdate, params.walletType, params.changeMethod, amount);
      await insertHistoryRecords(tx, toUpdate, params, amount, requestBatchId, reason, meta);
    }

    totalAffected += toUpdate.length;
    totalSkipped += skipped.length;

    if (wallets.length < BATCH_SIZE) break;
    cursor = lastId;
  }

  return { affectedCount: totalAffected, skippedCount: totalSkipped, requestBatchId };
}

/** カーソルベースでバッチ取得（行ロック付き） */
async function selectBatch(
  tx: TransactionClient,
  params: BulkAdjustByTypeParams,
  cursor: string | null,
  limit: number,
): Promise<Wallet[]> {
  const selectFields = {
    id: WalletTable.id,
    user_id: WalletTable.user_id,
    type: WalletTable.type,
    balance: WalletTable.balance,
    locked_balance: WalletTable.locked_balance,
    updatedAt: WalletTable.updatedAt,
  };

  const conditions = [eq(WalletTable.type, params.walletType)];
  if (cursor) {
    conditions.push(gt(WalletTable.id, cursor));
  }

  if (params.role) {
    const rows = await tx
      .select(selectFields)
      .from(WalletTable)
      .innerJoin(UserTable, eq(WalletTable.user_id, UserTable.id))
      .where(and(...conditions, eq(UserTable.role, params.role)))
      .orderBy(WalletTable.id)
      .limit(limit)
      .for("update", { of: WalletTable });
    return rows as Wallet[];
  }

  const rows = await tx
    .select(selectFields)
    .from(WalletTable)
    .where(and(...conditions))
    .orderBy(WalletTable.id)
    .limit(limit)
    .for("update", { of: WalletTable });
  return rows as Wallet[];
}

/** ウォレットを更新対象とスキップ対象に振り分ける */
function classifyWallets(
  wallets: Wallet[],
  changeMethod: string,
  amount: number,
): { toUpdate: WalletWithNext[]; skipped: Wallet[] } {
  const toUpdate: WalletWithNext[] = [];
  const skipped: Wallet[] = [];

  for (const w of wallets) {
    let nextBalance = w.balance;
    let nextLockedBalance = w.locked_balance;

    if (changeMethod === "SET") {
      nextBalance = amount;
      if (nextLockedBalance > nextBalance) {
        nextLockedBalance = nextBalance;
      }
    } else if (changeMethod === "INCREMENT") {
      nextBalance += amount;
    } else if (changeMethod === "DECREMENT") {
      const available = w.balance - w.locked_balance;
      if (available < amount) {
        skipped.push(w);
        continue;
      }
      nextBalance -= amount;
    }

    // 変更がないウォレットはスキップ
    if (nextBalance === w.balance && nextLockedBalance === w.locked_balance) {
      skipped.push(w);
      continue;
    }

    toUpdate.push({ ...w, nextBalance, nextLockedBalance });
  }

  return { toUpdate, skipped };
}

/** バルクUPDATE: changeMethod に応じた一括更新（ロット会計込み） */
async function executeBalanceUpdate(
  tx: TransactionClient,
  wallets: WalletWithNext[],
  walletType: WalletTypeValue,
  changeMethod: string,
  amount: number,
): Promise<void> {
  const walletIds = wallets.map((w) => w.id);

  if (changeMethod === "SET") {
    // LEAST で locked_balance を新 balance 以下に抑える（CASE WHEN 不要）
    await tx
      .update(WalletTable)
      .set({
        balance: amount,
        locked_balance: sql`LEAST(${WalletTable.locked_balance}, ${amount})`,
        updatedAt: new Date(),
      })
      .where(inArray(WalletTable.id, walletIds));
    await rebaselineLotsBulk(tx, { walletIds, walletType, newBalance: amount });
  } else if (changeMethod === "INCREMENT") {
    await tx
      .update(WalletTable)
      .set({
        balance: sql`${WalletTable.balance} + ${amount}`,
        updatedAt: new Date(),
      })
      .where(inArray(WalletTable.id, walletIds));
    await grantLotsBulk(tx, { walletIds, walletType, amount });
  } else if (changeMethod === "DECREMENT") {
    await tx
      .update(WalletTable)
      .set({
        balance: sql`${WalletTable.balance} - ${amount}`,
        updatedAt: new Date(),
      })
      .where(inArray(WalletTable.id, walletIds));
    await consumeLotsFifoBulk(tx, { walletIds, walletType, amount });
  }
}

/** バルクINSERT: 履歴レコード一括作成 */
async function insertHistoryRecords(
  tx: TransactionClient,
  wallets: WalletWithNext[],
  params: BulkAdjustByTypeParams,
  amount: number,
  requestBatchId: string,
  reason: ResolvedWalletReason,
  meta: WalletHistoryMeta | null,
): Promise<void> {
  const historyValues = wallets.map((w) => ({
    user_id: w.user_id,
    type: params.walletType,
    change_method: params.changeMethod as "INCREMENT" | "DECREMENT" | "SET",
    points_delta: params.changeMethod === "SET" ? w.nextBalance : amount,
    balance_before: w.balance,
    balance_after: w.nextBalance,
    source_type: params.sourceType as "user_action" | "admin_action" | "system",
    request_batch_id: requestBatchId,
    reason: params.reason ?? null,
    ...toHistoryReason(reason),
    meta: meta ?? {},
  }));

  await tx.insert(WalletHistoryTable).values(historyValues);

  // 場面『残高の変更』(同じ tx、この束で変わった全員の並びで 1 回)
  await raiseWalletBalanceChanged(tx, {
    walletType: params.walletType,
    changeMethod: params.changeMethod,
    amount,
    sourceType: params.sourceType,
    reason: params.reason ?? null,
    reasonCategory: reason.reasonCategory,
    reasonKey: reason.reasonKey,
    requestBatchId,
    changes: wallets.map((w) => ({ userId: w.user_id, walletId: w.id, balanceBefore: w.balance, balanceAfter: w.nextBalance })),
  });
}
