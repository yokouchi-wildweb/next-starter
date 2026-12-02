// src/domains/core/messaging/entities/messagePromotionConsentEvent/drizzle.ts
//
// 宣伝のメールの同意の履歴(D229・D230): 足すだけ。特定電子メール法の記録(いつ・どの画面で・どの文言で・どの宛先に)。
// users に FK を張らない(退会・物理削除の後も保存の期限まで残す)。
// 退会・削除の後片付けが retain_until(退会日 + 保存の日数)を書き、期限削除の項目(pii)が過ぎた行を消す。再登録で retain_until を外す

import { sql } from "drizzle-orm";
import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { MESSAGE_PROMOTION_CONSENT_ACTIONS, MESSAGE_PROMOTION_CONSENT_SOURCES } from "./schema";

export const MessagePromotionConsentEventTable = pgTable(
  "message_promotion_consent_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    /** 利用者の id。FK なし: 利用者の行が消えても履歴は残す */
    user_id: uuid("user_id").notNull(),
    /** grant = 同意した / withdraw = 取り下げた */
    action: text("action")
      .$type<(typeof MESSAGE_PROMOTION_CONSENT_ACTIONS)[number]>()
      .notNull(),
    occurred_at: timestamp("occurred_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    /** 取った・取り下げた画面の鍵(登録の画面・部品を置いた画面・配信停止) */
    surface: text("surface").notNull(),
    source: text("source")
      .$type<(typeof MESSAGE_PROMOTION_CONSENT_SOURCES)[number]>()
      .notNull(),
    /** 見せた文言の版(message_promotion_consent_texts の鍵)。取り下げは null。FK なし: 写しの消し方に縛られない */
    text_version: text("text_version"),
    /** その時の宛先のメール(記録の義務: 宛先が分かること) */
    address: text("address"),
    /** 取り下げを結ぶ送信(配信停止のリンクだけ)。FK なし: 送信は保持の掃除で消える */
    source_dispatch_id: uuid("source_dispatch_id"),
    /** 残す期限。null = アカウントがある間(消さない)。退会・削除で退会日 + 保存の日数 */
    retain_until: timestamp("retain_until", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    // 利用者ごとの履歴(再登録で retain_until を外す・本人の記録を引く)
    index("idx_message_promotion_consent_events_user").on(table.user_id, table.occurred_at),
    // 期限削除の項目が期限のある行だけを引く。述語は SQL と同じ文字で書く(db:push:check が 0 になる)
    index("idx_message_promotion_consent_events_retain")
      .on(table.retain_until)
      .where(sql`retain_until IS NOT NULL`),
  ],
);
