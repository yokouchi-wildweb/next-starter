// src/domains/core/auth/entities/authIdentity/drizzle.ts
// 身元の表(D97・D54 (1)(4)・D55・D90)。1 行 = 利用者が持つ身元 1 つ = (issuer, subject)。利用者 1 人に 0..n(デモ・管理者が作った利用者は 0 もある)。
// - issuer: 確かめたトークンの iss をそのまま(開いた文字列)。自前の資格は "local"
// - subject: 提供元の変わらない id
// - メール・表示名・確かめ済みの印は持たない(メールは users.email だけ、表示名などは auth_provider_infos)
// 書き手・読み手は 02-5 以降(つなぐ・登録・切り替え)。この表は 02-4 で置くだけ

import { index, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { UserTable } from "@/domains/core/user/entities/drizzle";

export const AuthIdentityTable = pgTable(
  "auth_identities",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    user_id: uuid("user_id")
      .notNull()
      .references(() => UserTable.id, { onDelete: "cascade" }),
    issuer: text("issuer").notNull(),
    subject: text("subject").notNull(),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    last_used_at: timestamp("last_used_at", { withTimezone: true }),
  },
  (table) => [
    // 身元の鍵: 同じ (issuer, subject) は 1 行だけ
    uniqueIndex("auth_identities_issuer_subject_idx").on(table.issuer, table.subject),
    index("auth_identities_user_id_idx").on(table.user_id),
  ],
);
