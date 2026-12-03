// src/domains/core/providerEvent/entities/providerEventReceipt/drizzle.ts
// 提供元の出来事の受け取りの記録(D61 (4))。webhook の受け口は署名を確かめた後にここへ 1 行書いてから処理する
// - (provider, event_id) は一意: 同じ出来事の 2 度目は書かず、受け口は処理せずに 200(重複を消す)
// - processed_at = 処理を終えた時刻。null = まだ(厳しい段で記録だけした行も。後で流すのは汎用の受け口 02-5)
// - payload は利用者のデータを含む: 処理を終えて 30 日の行は増設点 expiryRules の項目が消す

import { index, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

export const ProviderEventReceiptTable = pgTable(
  "provider_event_receipts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    provider: text("provider").notNull(),
    event_id: text("event_id").notNull(),
    received_at: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    payload: jsonb("payload").$type<unknown>().notNull(),
    processed_at: timestamp("processed_at", { withTimezone: true }),
  },
  (table) => [
    // 同じ提供元の同じ出来事は 1 行(重複の受け取りを消す)
    uniqueIndex("provider_event_receipts_provider_event_unique").on(table.provider, table.event_id),
    // 未処理の行を古い順に(後で流す側)・処理済みの古い行を消す側
    index("provider_event_receipts_processed_received_idx").on(table.processed_at, table.received_at),
  ],
);
