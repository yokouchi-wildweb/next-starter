// src/domains/core/auth/entities/authRegistrationTicket/drizzle.ts
// 登録の券(D77・D91 (b)(c)(e)・D83)。確かめた人がフォームを出すまでの間の記録(users の行はまだ無い = users への FK は無い)。
// - token_hash: 券の値のハッシュだけ(平文は「続ける」を押したブラウザの httpOnly の Cookie と対)
// - identity: 外部の身元で来た時の { issuer, subject, received }、destination: 戻り先、marks: 招待のコード・獲得の印
// - entry: 入り口(/entry の事前登録を含む)
// 使えば消し、残りは期限 expires_at(既定 1 時間、プロジェクトの値)で増設点 expiryRules の項目 plugs/expiryRules/registrationTicketsPrune.ts が消す
// 書き手・読み手は 02-6(登録の流れ)

import { jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

/**
 * 券の外部の身元(jsonb)。uses = 1 回の許可で頼んだ用途(本登録の送信が全部付ける、D149)・grantedScopes = 提供元が許した範囲・
 * keys = 受け取った鍵(暗号にしたまま、connections/store.ts の sealConnectionKeys)。古い券は uses が無い(= login だけ)
 */
export type AuthRegistrationTicketIdentity = {
  issuer: string;
  subject: string;
  received: Record<string, unknown>;
  uses?: string[];
  grantedScopes?: string[] | null;
  keys?: Array<{ slot: string; accessToken: string; refreshToken: string | null; expiresAt: string | null }>;
};

export const AuthRegistrationTicketTable = pgTable("auth_registration_tickets", {
  id: uuid("id").defaultRandom().primaryKey(),
  token_hash: text("token_hash").notNull().unique(),
  email: text("email"),
  entry: text("entry").notNull(),
  identity: jsonb("identity").$type<AuthRegistrationTicketIdentity>(),
  destination: text("destination"),
  marks: jsonb("marks").$type<Record<string, unknown>>(),
  expires_at: timestamp("expires_at", { withTimezone: true }).notNull(),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
