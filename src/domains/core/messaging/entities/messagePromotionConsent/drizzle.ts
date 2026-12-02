// src/domains/core/messaging/entities/messagePromotionConsent/drizzle.ts
//
// 宣伝のメールの同意の今の状態(D229): 利用者 1 人に 1 行。行が無い = まだ無い = 宣伝のメールを送らない。
// 利用者の好み(message_preferences)・お知らせとは別物で、宣伝のメールだけに効く。
// 退会の後片付け(userLifecycle の項目)が消し、物理削除は FK の cascade で消える。記録は履歴(message_promotion_consent_events)が持つ

import { UserTable } from "@/domains/user/entities/drizzle";
import { pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { MESSAGE_PROMOTION_CONSENT_STATES } from "./schema";

export const MessagePromotionConsentTable = pgTable(
  "message_promotion_consents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    user_id: uuid("user_id")
      .notNull()
      .references(() => UserTable.id, { onDelete: "cascade" }),
    /** granted = 同意した / withdrawn = 取り下げた */
    state: text("state")
      .$type<(typeof MESSAGE_PROMOTION_CONSENT_STATES)[number]>()
      .notNull(),
    /** 今の状態になった時刻(最後の履歴の occurred_at) */
    changed_at: timestamp("changed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    /** 今の状態を書いた履歴の行。FK なし: 履歴は保存の期限で消える */
    last_event_id: uuid("last_event_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [uniqueIndex("uq_message_promotion_consents_user").on(table.user_id)],
);
