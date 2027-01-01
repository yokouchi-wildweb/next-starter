// src/domains/core/auth/entities/authPasswordCredential/drizzle.ts
// パスワードの資格の表(D97・D101・D98)。身元 "local" 1 つに 1 行。ハッシュ・ログインの失敗の数・一時のロックはここだけが持つ(users には無い)。
// - hash_method: ハッシュの方式。argon2id(自前が今作る形)| scrypt(自前の古い形。ログインに成功すると argon2id に書き換わる)| firebase-scrypt(Firebase から持ち込んだハッシュ、D98。ログインに成功すると argon2id に書き換わる。照らすにはプロジェクトの鍵が要る)
// - ここは失敗の数と一時のロック。決まり(ロールの区分ごと)は authConfig.authLockout、永久のロックは users.status = security_locked(D97)
// 書き手・読み手は services/server/connections/store.ts を通る(登録・パスワードの設定・ログイン)

import { integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { AuthIdentityTable } from "../authIdentity/drizzle";

export const AUTH_PASSWORD_HASH_METHODS = ["argon2id", "scrypt", "firebase-scrypt"] as const;
export type AuthPasswordHashMethod = (typeof AUTH_PASSWORD_HASH_METHODS)[number];

export const AuthPasswordCredentialTable = pgTable("auth_password_credentials", {
  id: uuid("id").defaultRandom().primaryKey(),
  identity_id: uuid("identity_id")
    .notNull()
    .unique()
    .references(() => AuthIdentityTable.id, { onDelete: "cascade" }),
  hash: text("hash").notNull(),
  hash_method: text("hash_method").$type<AuthPasswordHashMethod>().notNull(),
  failed_login_count: integer("failed_login_count").notNull().default(0),
  locked_until: timestamp("locked_until", { withTimezone: true }),
  last_failed_login_at: timestamp("last_failed_login_at", { withTimezone: true }),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
