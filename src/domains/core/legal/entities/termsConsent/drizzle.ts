// src/domains/core/legal/entities/termsConsent/drizzle.ts
// 規約の同意の記録(D109・D63 (3)・D48 (3))。1 行 = 利用者がある文書のある版に同意した 1 回。足すだけで、書き換えない・消さない(利用者が消えれば一緒に消える)。
// - document: 文書の種類(terms・privacy …)
// - version: 文書の lastUpdatedAt の文字列をそのまま(無ければ enactedAt)。日付の型にしない
// - 退会からの再入会では取り直す(D63 (3))
// 書き手・読み手は 02-6(登録のフォームを出した時・再入会)

import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { UserTable } from "@/domains/core/user/entities/drizzle";

export const LegalTermsConsentTable = pgTable(
  "legal_terms_consents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    user_id: uuid("user_id")
      .notNull()
      .references(() => UserTable.id, { onDelete: "cascade" }),
    document: text("document").notNull(),
    version: text("version").notNull(),
    agreed_at: timestamp("agreed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("legal_terms_consents_user_id_idx").on(table.user_id)],
);
