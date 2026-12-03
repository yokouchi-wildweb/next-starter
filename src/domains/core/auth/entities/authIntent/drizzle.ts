// src/domains/core/auth/entities/authIntent/drizzle.ts
// 資格の操作の意図の表(D58 (1))。提供元(口 auth の外部の実装)へ資格を書く操作を 3 段で行う時の ① の記録:
// ① 短い取引で意図を積む → ② 取引の外で提供元を呼ぶ → ③ 本体の取引で DB を書き意図を閉じる(../../services/server/credentials)。
// ②と③の間で落ちた意図は照合の仕事(cron auth-intent-reconcile)が提供元と DB を見比べて閉じる(作ったアカウントは消す)。
// - operation: create_account | set_password | set_login_email | set_login_phone
// - target: 目標の値(メール・電話)だけ。パスワード等の秘密は書かない
// - status: pending → done(③ が閉じた)| failed(提供元が断った・照合で合わせられない)| compensated(作ったアカウントを消した)
// - 閉じた行は 30 日で増設点 expiryRules の項目 plugs/expiryRules/authIntentsPrune.ts が消す

import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const AUTH_INTENT_OPERATIONS = ["create_account", "set_password", "set_login_email", "set_login_phone"] as const;
export type AuthIntentOperation = (typeof AUTH_INTENT_OPERATIONS)[number];

export const AUTH_INTENT_STATUSES = ["pending", "done", "failed", "compensated"] as const;
export type AuthIntentStatus = (typeof AUTH_INTENT_STATUSES)[number];

export const AuthIntentTable = pgTable(
  "auth_intents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    user_id: uuid("user_id"),
    operation: text("operation").$type<AuthIntentOperation>().notNull(),
    provider_type: text("provider_type").notNull(),
    account_id: text("account_id"),
    target: text("target"),
    status: text("status").$type<AuthIntentStatus>().notNull().default("pending"),
    last_error: text("last_error"),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    closed_at: timestamp("closed_at", { withTimezone: true }),
  },
  (table) => [
    // 照合が拾う順: 古い pending から
    index("auth_intents_status_created_idx").on(table.status, table.created_at),
  ],
);
