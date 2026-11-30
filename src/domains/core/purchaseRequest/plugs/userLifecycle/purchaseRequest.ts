// src/domains/core/purchaseRequest/plugs/userLifecycle/purchaseRequest.ts
// 利用者の節目 cleanup(退会・ソフトデリート)で未処理の購入リクエスト(pending / processing)を expired にキャンセル。
// 任意(required: false): 失敗はこの項目の savepoint だけ戻して記録し、退会は続ける

import { gate } from "@/featureGate";
import { cancelPending } from "@/domains/core/purchaseRequest/services/server/cancelPending";

import type { UserLifecycleItem } from "@/domains/core/user/types";

export const item: UserLifecycleItem = {
  required: false,
  enabled: () => gate.enabled("payment"),
  cleanup: {
    tx: (event, tx) => cancelPending(event.userId, tx),
  },
};
