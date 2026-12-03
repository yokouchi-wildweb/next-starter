// src/domains/core/providerEvent/services/server/index.ts
// 提供元の出来事の公開の入口(server)。webhook の受け口が署名を確かめた後に呼ぶ。README: ../../README.md
// - recordReceipt(input, tx?) → { id, duplicate, processed } / markProcessed(id, tx?)
// - receive(input, process, { recordOnlyWhenStrict?, shouldMark? }): 記録 → 処理 → 処理済みの印を 1 つで(重複の処理済みは skipped、厳しい段の記録だけは deferred)
// - 処理の待ち行列(汎用の受け口 = ドメイン認証の connections/events が使う): claimUnprocessed(id, tx)・recordFailure(id, error)・listUnprocessed(...)
//   と失敗の上限 RECEIPT_MAX_ATTEMPTS
// - eventIdOfBody(rawBody): 出来事の id を持たない提供元の代わりの id(本文の sha256)

import { createHash } from "node:crypto";

import { isFreezeStrict } from "@/lib/drizzle";

import { createReceipts } from "./receipts";
import { claimUnprocessed, drizzleReceiptStore, listUnprocessed, recordFailure } from "./store";

const receipts = createReceipts({ store: drizzleReceiptStore, isStrict: isFreezeStrict });

export const providerEventService = {
  recordReceipt: receipts.recordReceipt,
  markProcessed: receipts.markProcessed,
  receive: receipts.receive,
  claimUnprocessed,
  recordFailure,
  listUnprocessed,
};

export { RECEIPT_MAX_ATTEMPTS } from "../../constants";

/** 出来事の id を契約で渡さない提供元の代わりの id: 生の本文の sha256(同じ本文の再送 = 同じ id) */
export function eventIdOfBody(rawBody: string): string {
  return `sha256:${createHash("sha256").update(rawBody).digest("hex")}`;
}

/** 生の本文を記録の payload に: JSON ならその値、ほか(フォームの本文など)は { raw } */
export function payloadOfBody(rawBody: string): unknown {
  try {
    return JSON.parse(rawBody) as unknown;
  } catch {
    return { raw: rawBody };
  }
}

export type { ProviderEventInput, ReceiveOutcome, RecordReceiptResult } from "./receipts";
export type { PendingReceipt } from "./store";
