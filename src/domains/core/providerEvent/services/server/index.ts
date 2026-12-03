// src/domains/core/providerEvent/services/server/index.ts
// 提供元の出来事の公開の入口(server)。webhook の受け口が署名を確かめた後に呼ぶ。README: ../../README.md
// - recordReceipt(input, tx?) → { id, duplicate, processed } / markProcessed(id, tx?)
// - processReceipt(id, process): 記録 1 行 = 1 つの取引(押さえ → 処理 → 印)、失敗は数えて上限で隔離
// - runProviderEventReplay({ budgetMs }): 増設点 providerEventProcessors の項目で未処理の行を後で流す(cron provider-event-replay)
// - 待ち行列の部品: claimUnprocessed(id, tx)・recordFailure(id, error)・listUnprocessed(...)、失敗の上限 RECEIPT_MAX_ATTEMPTS
// - eventIdOfBody(rawBody): 出来事の id を持たない提供元の代わりの id(本文の sha256)

import { createHash } from "node:crypto";

import { gate } from "@/featureGate";
import { withOutbox } from "@/domains/core/outbox/services/server";

import { RECEIPT_MAX_ATTEMPTS } from "../../constants";
import { providerEventProcessors } from "../../extensions/providerEventProcessors";
import { createProcessReceipt } from "./process";
import { createReceipts } from "./receipts";
import { createReplay } from "./replay";
import { claimUnprocessed, drizzleReceiptStore, listUnprocessed, recordFailure } from "./store";

const receipts = createReceipts({ store: drizzleReceiptStore });

const processReceipt = createProcessReceipt({
  runInTx: (fn) => withOutbox(({ tx }) => fn(tx)),
  claimUnprocessed,
  markProcessed: (id, tx) => drizzleReceiptStore.markProcessed(id, tx),
  recordFailure,
  maxAttempts: RECEIPT_MAX_ATTEMPTS,
});

const runProviderEventReplay = createReplay({
  // 項目は使う時に読む(load: "lazy": 項目が読む受け口の service がこの入口を読むため)
  processors: () => Promise.all(gate.plugs(providerEventProcessors).map((entry) => entry.load())),
  listUnprocessed,
  processReceipt,
  maxAttempts: RECEIPT_MAX_ATTEMPTS,
});

export const providerEventService = {
  recordReceipt: receipts.recordReceipt,
  markProcessed: receipts.markProcessed,
  processReceipt,
  runProviderEventReplay,
  claimUnprocessed,
  recordFailure,
  listUnprocessed,
};

export { RECEIPT_MAX_ATTEMPTS };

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

export type { ProviderEventInput, RecordReceiptResult } from "./receipts";
export type { ProcessReceiptOutcome } from "./process";
export type { ProviderEventReplayResult } from "./replay";
export type { PendingReceipt, ProviderEventProcessor } from "../../types";
