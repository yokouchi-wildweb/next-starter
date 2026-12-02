// src/domains/core/messaging/entities/messagePromotionConsentText/drizzle.ts
//
// 宣伝のメールの同意で見せた文言の写し(D231): 文言の版 = 描いた文言の sha256。同じ文言は 1 行。
// 履歴(message_promotion_consent_events.text_version)が版で指す(FK なし)

import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const MessagePromotionConsentTextTable = pgTable("message_promotion_consent_texts", {
  /** 描いた文言の sha256 */
  text_version: text("text_version").primaryKey(),
  /** 描いた文言そのもの */
  text: text("text").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
