// src/domains/core/auth/entities/authProviderInfo/drizzle.ts
// 提供元の情報の入れ物(D60・D57・D59)。1 行 = 身元 × 項目の名前(OIDC の標準の名前か「提供元:名前」)。値の形は項目の宣言が決める。
// - メール・画像は入れない(メールは users.email だけ、画像は取らない)
// - 身元が消えれば一緒に消える
// 書き手・読み手は 02-5 以降(許可のたび・認証のたびに写す、つないだ一覧)

import { jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { AuthIdentityTable } from "../authIdentity/drizzle";

export const AuthProviderInfoTable = pgTable(
  "auth_provider_infos",
  {
    identity_id: uuid("identity_id")
      .notNull()
      .references(() => AuthIdentityTable.id, { onDelete: "cascade" }),
    item: text("item").notNull(),
    value: jsonb("value").$type<unknown>().notNull(),
    copied_at: timestamp("copied_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ name: "auth_provider_infos_pk", columns: [table.identity_id, table.item] })],
);
