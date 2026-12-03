// src/domains/core/auth/entities/authUseGrant/drizzle.ts
// 用途の許可の表(D54 (2)(4)(5)・D55・D63 (7))。1 行 = 身元 × 用途(login・notify・API … 用途の項目が宣言する名前)。
// - scope: 提供元が許した範囲(無ければ null)
// - provider_state: 提供元の側の状態(LINE の友だちの状態など、用途の項目の形)
// - 1 人あたりの上限は用途の項目の宣言(DB の鍵ではない)
// 書き手・読み手は 02-5 以降(つなぐ・用途を足す・退会)

import { jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { AuthIdentityTable } from "../authIdentity/drizzle";

export const AuthUseGrantTable = pgTable(
  "auth_use_grants",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    identity_id: uuid("identity_id")
      .notNull()
      .references(() => AuthIdentityTable.id, { onDelete: "cascade" }),
    use: text("use").notNull(),
    scope: text("scope").array(),
    provider_state: jsonb("provider_state").$type<Record<string, unknown>>(),
    granted_at: timestamp("granted_at", { withTimezone: true }).notNull().defaultNow(),
    last_authenticated_at: timestamp("last_authenticated_at", { withTimezone: true }),
  },
  (table) => [uniqueIndex("auth_use_grants_identity_use_idx").on(table.identity_id, table.use)],
);
