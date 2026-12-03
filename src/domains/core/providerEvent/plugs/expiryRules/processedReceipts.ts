// src/domains/core/providerEvent/plugs/expiryRules/processedReceipts.ts
// 増設点 expiryRules の項目: 処理を終えて 30 日の受け取りの記録を消す(payload は利用者のデータを含む = 個人情報の削除、fork の上書きで止められない)
// 未処理の行(processed_at が null)は消さない: 後で流す(02-5)まで残す

import { sql } from "drizzle-orm";

import type { ExpiryRule } from "@/lib/cron/points";

import { PROCESSED_RECEIPT_RETENTION_DAYS } from "../../constants";

export const rule: ExpiryRule = {
  table: "provider_event_receipts",
  key: "id",
  rule: { kind: "age", column: "processed_at", days: PROCESSED_RECEIPT_RETENTION_DAYS },
  where: sql`processed_at is not null`,
  pii: true,
};
