// src/domains/core/wallet/types/balanceChanged.ts
// 場面『残高の変更』(lib/scenes、名前 "wallet.balanceChanged"、段 tx だけ)の出来事と項目の型。
// 受け口 walletBalanceChanged: <ドメイン>/plugs/walletBalanceChanged/<名前>.ts の export const item。起こす所 = 調整の履歴を書いた所
// (adjustBalance・bulkAdjustByUsers・bulkAdjustByType)。書き方: src/domains/core/wallet/Extension.md「残高の変更の場面(拡張点 walletBalanceChanged)」

import type { SceneItem } from "@/lib/scenes";
import type { TransactionClient } from "@/lib/drizzle";

import type { WalletTypeValue } from "@/domains/core/wallet/types/walletField";
import type { WalletHistoryChangeMethodValue, WalletHistorySourceTypeValue } from "@/domains/core/walletHistory/types/walletHistoryField";

/** 残高が変わった 1 人 */
export type WalletBalanceChange = {
  userId: string;
  walletId: string;
  balanceBefore: number;
  balanceAfter: number;
};

/** 1 回の調整の出来事(単件は 1 件の並び、一括は変わった全員の並び。一括付与は額ごとに 1 回) */
export type WalletBalanceChangedEvent = {
  walletType: WalletTypeValue;
  changeMethod: WalletHistoryChangeMethodValue;
  /** 調整の額(SET は設定した残高) */
  amount: number;
  sourceType: WalletHistorySourceTypeValue;
  reason: string | null;
  reasonCategory: string | null;
  /** 付与の種類(walletHistory/reasonKeys の key、無ければ null) */
  reasonKey: string | null;
  requestBatchId: string;
  changes: readonly WalletBalanceChange[];
};

/** 受け口 walletBalanceChanged の項目(段は tx だけ。afterCommit の段を書くと走らせ手が投げる) */
export type WalletBalanceChangedItem = SceneItem<WalletBalanceChangedEvent, TransactionClient>;
