// src/domains/core/wallet/services/server/wrappers/adjustBalance.ts

import type { AdjustWalletParams, WalletAdjustmentResult, AdjustBalanceOptions } from "@/domains/core/wallet/services/types";
import { WalletHistoryTable } from "@/domains/core/walletHistory/entities/drizzle";
import { WalletTable } from "@/domains/core/wallet/entities/drizzle";
import { eq } from "drizzle-orm";
import { DomainError } from "@/lib/errors";
import { auditLogger } from "@/domains/core/auditLog/services/server";
import {
  consumeLotsFifo,
  grantLot,
  rebaselineLots,
} from "@/domains/core/wallet/services/server/lots/lotAccounting";
import { isExpirationEnabled } from "@/domains/core/wallet/utils/expiration";
import {
  ensureNotBelowLockedBalance,
  ensureSufficientAvailable,
  getOrCreateWallet,
  normalizeAmount,
  resolveRequestBatchId,
  sanitizeMeta,
  runWithTransaction,
  type TransactionClient,
} from "./utils";
import { resolveWalletReason } from "./reasonKey";
import { raiseWalletBalanceChanged } from "@/domains/core/wallet/services/server/scenes/balanceChanged";

// ウォレット系の audit retention（コンプライアンス対応で 2 年）
const WALLET_AUDIT_RETENTION_DAYS = 730;

export async function adjustBalance(
  params: AdjustWalletParams,
  tx?: TransactionClient,
  options?: AdjustBalanceOptions,
): Promise<WalletAdjustmentResult> {
  return runWithTransaction(tx, async (trx) => {
    // 有効期限が有効な通貨は必ず行ロックで読む: 失効スイープ（system 書き込み）と並走した際、
    // ロックなし読取→絶対値 UPDATE がスイープの減算を上書き消失させ、ロット不変条件が壊れるため。
    // 無効な通貨では従来挙動（options.lock 指定時のみロック）と完全に同一
    const wallet = options?.wallet
      ?? await getOrCreateWallet(trx, params.userId, params.walletType, {
        lock: options?.lock || isExpirationEnabled(params.walletType),
      });
    const amount =
      params.changeMethod === "SET"
        ? normalizeAmount(params.amount, { allowZero: true })
        : normalizeAmount(params.amount);

    let nextBalance = wallet.balance;
    if (params.changeMethod === "INCREMENT") {
      nextBalance += amount;
    } else if (params.changeMethod === "DECREMENT") {
      ensureSufficientAvailable(wallet, amount);
      nextBalance -= amount;
    } else if (params.changeMethod === "SET") {
      nextBalance = amount;
    } else {
      throw new DomainError("未知の変更方法です。", { status: 400 });
    }

    ensureNotBelowLockedBalance(wallet, nextBalance);

    const [updated] = await trx
      .update(WalletTable)
      .set({
        balance: nextBalance,
        updatedAt: new Date(),
      })
      .where(eq(WalletTable.id, wallet.id))
      .returning();

    if (!updated) {
      throw new DomainError("ウォレットの更新に失敗しました。", { status: 500 });
    }

    // ロット会計: 有効期限が有効な walletType のみ内部で処理される（無効なら no-op）。
    // skipHistory でも必ず実行する（履歴と違いロットは残高との不変条件を持つため省略不可）
    if (params.changeMethod === "INCREMENT") {
      await grantLot(trx, { walletId: wallet.id, walletType: params.walletType, amount });
    } else if (params.changeMethod === "DECREMENT") {
      await consumeLotsFifo(trx, { walletId: wallet.id, walletType: params.walletType, amount });
    } else {
      // SET: 取得時期の情報が失われるため、全ロットを現在取得扱いで置き直す
      await rebaselineLots(trx, { walletId: wallet.id, walletType: params.walletType, newBalance: nextBalance });
    }

    // skipHistory: true の場合は履歴記録をスキップ
    if (options?.skipHistory) {
      return { wallet: updated, history: null };
    }

    const historyMeta = sanitizeMeta(params.meta);
    const reason = resolveWalletReason(params);
    const requestBatchId = resolveRequestBatchId(params.requestBatchId);

    const [history] = await trx
      .insert(WalletHistoryTable)
      .values({
        user_id: params.userId,
        type: params.walletType,
        change_method: params.changeMethod,
        points_delta: params.changeMethod === "SET" ? nextBalance : amount,
        balance_before: wallet.balance,
        balance_after: nextBalance,
        source_type: params.sourceType,
        request_batch_id: requestBatchId,
        reason: params.reason ?? null,
        reason_category: reason.reasonCategory,
        reason_key: reason.reasonKey,
        meta: historyMeta ?? undefined,
      })
      .returning();

    if (!history) {
      throw new DomainError("ウォレット履歴の記録に失敗しました。", { status: 500 });
    }

    // 「介入」ログ: 管理者残高調整を audit に残す。
    // actor は ALS から自動注入される（admin/system/user を区別する用途）。
    await auditLogger.record({
      targetType: "wallet",
      targetId: updated.id,
      subjectUserId: params.userId,
      action: "wallet.balance.adjusted",
      before: { balance: wallet.balance, locked_balance: wallet.locked_balance },
      after: { balance: updated.balance, locked_balance: updated.locked_balance },
      metadata: {
        userId: params.userId,
        walletType: params.walletType,
        changeMethod: params.changeMethod,
        amount,
        sourceType: params.sourceType,
        requestBatchId: history.request_batch_id,
        reasonCategory: reason.reasonCategory,
        reasonKey: reason.reasonKey,
        walletHistoryId: history.id,
      },
      reason: params.reason ?? null,
      retentionDays: WALLET_AUDIT_RETENTION_DAYS,
      tx: trx,
    });

    // 場面『残高の変更』(同じ tx、項目の tx の段。required の項目が投げれば調整ごと戻る)
    await raiseWalletBalanceChanged(trx, {
      walletType: params.walletType,
      changeMethod: params.changeMethod,
      amount,
      sourceType: params.sourceType,
      reason: params.reason ?? null,
      reasonCategory: reason.reasonCategory,
      reasonKey: reason.reasonKey,
      requestBatchId,
      changes: [{ userId: params.userId, walletId: updated.id, balanceBefore: wallet.balance, balanceAfter: nextBalance }],
    });

    return { wallet: updated, history };
  });
}
