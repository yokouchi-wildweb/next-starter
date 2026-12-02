// src/domains/core/messaging/entities/messagePromotionConsentEvent/schema.ts

/** 履歴の動き(message_promotion_consent_events.action) */
export const MESSAGE_PROMOTION_CONSENT_ACTIONS = ["grant", "withdraw"] as const;

/**
 * 履歴の入口(message_promotion_consent_events.source)
 * - signup: 登録の欄 / component: 公開の部品と hook(後から取る道、D232)
 * - one_click: 宣伝のメールのヘッダの 1 押し(List-Unsubscribe-Post)/ unsubscribe_page: 本文のリンクの確認ページ
 * - import: 外で取った同意の取り込み(task は今は無い。入口の値だけ持つ)
 */
export const MESSAGE_PROMOTION_CONSENT_SOURCES = [
  "signup",
  "component",
  "one_click",
  "unsubscribe_page",
  "import",
] as const;
