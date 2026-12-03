// src/domains/core/auth/plugs/expiryRules/authIntentsPrune.ts
// 増設点 expiryRules の項目: 閉じた資格の操作の意図(auth_intents の status が pending でない行)を、作ってから 30 日で消す。
// 目標の値(メール・電話)を持つので個人情報の削除(pii: true)。pending の行は照合(cron auth-intent-reconcile)が閉じるまで残す

import { sql } from "drizzle-orm";

import type { ExpiryRule } from "@/lib/cron/points";

/** 閉じた意図を残す日数 */
export const AUTH_INTENT_RETENTION_DAYS = 30;

export const rule: ExpiryRule = {
  table: "auth_intents",
  key: "id",
  rule: { kind: "age", column: "created_at", days: () => AUTH_INTENT_RETENTION_DAYS },
  where: sql`status <> 'pending'`,
  pii: true,
};
