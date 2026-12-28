// src/domains/core/wallet/services/server/notification/amountFormat.ts
// 残高の知らせ(失効の予告・失効の知らせ)で差し込む金額の整形

import { walletConfig, type WalletType } from "@/domains/wallet/config";

/** 金額を単位付きでフォーマット（例: "1,000 コイン"） */
export function formatAmount(amount: number, walletType: WalletType): string {
  const { unit } = walletConfig.currency[walletType];
  return `${amount.toLocaleString("ja-JP")} ${unit}`;
}
