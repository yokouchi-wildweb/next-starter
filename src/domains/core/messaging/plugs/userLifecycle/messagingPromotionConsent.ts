// src/domains/core/messaging/plugs/userLifecycle/messagingPromotionConsent.ts
// 利用者の節目で宣伝のメールの同意を片づける(D230)。門 messagingPromotionEmail は見ない(閉でも退会で記録を残し続けない)。
// - cleanup(退会・ソフトデリート)・hardDeleting(物理削除の直前): 状態の行を消し(同意なしに戻る)、履歴に残す日を付ける
//   (今 + messaging の設定 promotionConsent.retainDaysAfterClose。既に付いた行は変えない)。過ぎた履歴は期限削除の項目
//   plugs/expiryRules/messagePromotionConsentEvents.ts が消す
// - statusChanged の withdrawn → active(再登録・復元): 履歴の残す日を外す。同意は戻さない(もう一度同意するまで届かない)
// 個人の記録なので失敗したら退会ごと戻す(required)

import { closePromotionConsentOfUser, reopenPromotionConsentOfUser } from "@/domains/core/messaging/services/server";

import type { UserLifecycleItem } from "@/domains/core/user/types";

export const item: UserLifecycleItem = {
  required: true,
  cleanup: {
    tx: (event, tx) => closePromotionConsentOfUser(event.userId, tx),
  },
  hardDeleting: {
    tx: (event, tx) => closePromotionConsentOfUser(event.userId, tx),
  },
  statusChanged: {
    tx: async (event, tx) => {
      if (event.from === "withdrawn" && event.to === "active") await reopenPromotionConsentOfUser(event.userId, tx);
    },
  },
};
