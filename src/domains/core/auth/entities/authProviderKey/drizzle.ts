// src/domains/core/auth/entities/authProviderKey/drizzle.ts
// 提供元の鍵の表(D54 (1)(4)・D58 (2)・D63 (7))。1 行 = 身元 × 鍵の枠(枠の切り方は提供元の項目が宣言)。鍵を持つと宣言した用途だけが書く。
// - access_token_encrypted / refresh_token_encrypted: @/lib/crypto の encrypt / decrypt だけを通す(user_x_profiles と同じ暗号)。平文を書かない
// - unusable_at: 取り消しが済むまで使えない状態で持つ印(取り消しは送り箱、D58 (2))
// 書き手・読み手は 02-5 以降

import { pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { AuthIdentityTable } from "../authIdentity/drizzle";

export const AuthProviderKeyTable = pgTable(
  "auth_provider_keys",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    identity_id: uuid("identity_id")
      .notNull()
      .references(() => AuthIdentityTable.id, { onDelete: "cascade" }),
    slot: text("slot").notNull(),
    access_token_encrypted: text("access_token_encrypted").notNull(),
    refresh_token_encrypted: text("refresh_token_encrypted"),
    expires_at: timestamp("expires_at", { withTimezone: true }),
    unusable_at: timestamp("unusable_at", { withTimezone: true }),
  },
  (table) => [uniqueIndex("auth_provider_keys_identity_slot_idx").on(table.identity_id, table.slot)],
);
