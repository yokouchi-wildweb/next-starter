// src/domains/core/messaging/services/server/promotionConsent/dto.ts
//
// 本人の口 /api/me/messaging/promotion-consent の答えの形(client service と公開の hook も読む。型だけ)

/** 本人の宣伝のメールの同意の今 */
export type PromotionConsentView = {
  /** 門 messagingPromotionEmail が開か(閉なら部品を出さない) */
  open: boolean;
  /** granted / withdrawn / null = まだ無い */
  state: "granted" | "withdrawn" | null;
  /** チェックの文言(設定の値 promotionConsent.label。同意を記録する時の文言もこれ) */
  text: string;
};
