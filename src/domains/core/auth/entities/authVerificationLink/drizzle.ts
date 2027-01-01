// src/domains/core/auth/entities/authVerificationLink/drizzle.ts
// 確かめのリンク(D8・D83・D65・D67)。1 行 = 送ったリンク 1 つ。1 回だけ使え、「続ける」を押した時だけ使う(D65)。
// - token_hash: リンクの値のハッシュだけ
// - kind: signup | reset | email_change(メールのリンクでのログインは廃止、D67)
// - email: 宛先(正規化した値、メールの変更は新しい宛先)、user_id: 宛先の利用者(登録の前は null)
// - context: 送った時から「続ける」までに運ぶ値(新規登録: 入口・行き先・招待の印。改ざんされないよう URL に載せない)
// - 再送は同じ宛先 × 種類の前のリンクを使えなくする(索引 kind, email)
// 期限 expires_at を過ぎた行は(使った行も)増設点 expiryRules の項目 plugs/expiryRules/verificationLinksPrune.ts が消す
// 書き手・読み手は services/server/verificationLinks(登録・再設定・メールの変更)

import { index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { UserTable } from "@/domains/core/user/entities/drizzle";

export const AUTH_VERIFICATION_LINK_KINDS = ["signup", "reset", "email_change"] as const;
export type AuthVerificationLinkKind = (typeof AUTH_VERIFICATION_LINK_KINDS)[number];

/** リンクが運ぶ値(種類ごとの中身は送り手 services/server/verificationLinks が決める) */
export type AuthVerificationLinkContext = Record<string, unknown>;

export const AuthVerificationLinkTable = pgTable(
  "auth_verification_links",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    token_hash: text("token_hash").notNull().unique(),
    kind: text("kind").$type<AuthVerificationLinkKind>().notNull(),
    email: text("email").notNull(),
    user_id: uuid("user_id").references(() => UserTable.id, { onDelete: "cascade" }),
    context: jsonb("context").$type<AuthVerificationLinkContext>(),
    expires_at: timestamp("expires_at", { withTimezone: true }).notNull(),
    used_at: timestamp("used_at", { withTimezone: true }),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("auth_verification_links_kind_email_idx").on(table.kind, table.email)],
);
