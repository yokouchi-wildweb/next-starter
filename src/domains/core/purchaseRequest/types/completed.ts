// src/domains/core/purchaseRequest/types/completed.ts
// 場面『購入の完了』(lib/scenes、名前 "purchaseRequest.completed"、段 tx だけ)の出来事と項目の型。
// 受け口 purchaseRequestCompleteHooks: <ドメイン>/plugs/purchaseRequestCompleteHooks/<名前>.ts の export const item。
// 起こす所 = completePurchase(ウォレットの更新・クーポンの使用の後、マイルストーンの評価の前、購入の完了と同じ tx)。
// 書き方: src/domains/core/purchaseRequest/README.md「購入の完了の場面」

import type { SceneItem } from "@/lib/scenes";
import type { TransactionClient } from "@/lib/drizzle";

import type { PurchaseRequest } from "@/domains/core/purchaseRequest/entities/model";
import type { WalletHistory } from "@/domains/core/walletHistory/entities/model";

/** 完了した購入 1 件 */
export type PurchaseCompletedEvent = {
  /** 完了した購入リクエスト(wallet_history_id は確定した値) */
  purchaseRequest: PurchaseRequest;
  /**
   * ウォレット残高の更新の結果。history は null になりうる:
   * - wallet_topup の購入では WalletHistory が入る
   * - ウォレットの加算を伴わない購入(例: direct_sale)では null
   * wallet_topup だけを扱う項目は when か tx の頭で `if (!event.walletResult.history) return;` などで絞る
   */
  walletResult: { history: WalletHistory | null };
};

/**
 * 差す側の項目。order = 並び(小さいほど先、省略 0。同じ order は <ドメイン>/<名前> の順)。
 * required: true = tx の段が投げれば購入の完了ごと戻す / false = その項目だけ戻して記録し、購入は止めない
 */
export type PurchaseCompletedItem = SceneItem<PurchaseCompletedEvent, TransactionClient> & { readonly order?: number };
