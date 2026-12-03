// src/domains/core/providerEvent/services/server の記録・1 行の処理・後で流すのテスト(偽の表・偽の取引)。
// - recordReceipt: 記録・重複(処理済みか)・空の provider / eventId は投げる
// - processReceipt: 押さえて処理し同じ取引で印 / 処理済み・押さえられない行は skipped / 投げたら印を付けず数え、上限で隔離
// - runProviderEventReplay: 項目の頭の行だけ古い順に、1 回の中で失敗した行は拾い直さない、上限の行は拾わない、頭の重なりは投げる
// 実行: pnpm test src/domains/core/providerEvent/services/server/receipts.test.mts
import assert from "node:assert/strict";
import { test } from "node:test";

import type { PendingReceipt, ProviderEventProcessor } from "../../types/index.ts";
import { createProcessReceipt } from "./process.ts";
import { createReceipts, type ReceiptStore } from "./receipts.ts";
import { createReplay } from "./replay.ts";

type Row = PendingReceipt & { processed: boolean };

function fakeTable() {
  const rows: Row[] = [];
  const locked = new Set<string>();
  const TX = { tx: true } as never;
  const store: ReceiptStore<never> = {
    async insert(input) {
      const found = rows.find((row) => row.provider === input.provider && row.eventId === input.eventId);
      if (found) return { id: found.id, duplicate: true, processed: found.processed };
      const row: Row = { id: `r${rows.length + 1}`, ...input, attemptCount: 0, receivedAt: new Date(rows.length), processed: false };
      rows.push(row);
      return { id: row.id, duplicate: false, processed: false };
    },
    async markProcessed(id) {
      const row = rows.find((candidate) => candidate.id === id);
      if (row) row.processed = true;
    },
  };
  const processReceipt = createProcessReceipt({
    runInTx: (fn) => fn(TX),
    claimUnprocessed: async (id, tx) => {
      assert.equal(tx, TX);
      const row = rows.find((candidate) => candidate.id === id);
      return row && !row.processed && !locked.has(id) ? row : null;
    },
    markProcessed: async (id, tx) => {
      assert.equal(tx, TX, "印は処理と同じ取引");
      await store.markProcessed(id);
    },
    recordFailure: async (id) => {
      const row = rows.find((candidate) => candidate.id === id);
      if (!row) return 0;
      row.attemptCount += 1;
      return row.attemptCount;
    },
    maxAttempts: 3,
  });
  const listUnprocessed = async (input: { prefixes: readonly string[]; maxAttempts: number; limit: number }) =>
    rows
      .filter((row) => !row.processed && row.attemptCount < input.maxAttempts && input.prefixes.some((prefix) => row.provider.startsWith(prefix)))
      .slice(0, input.limit);
  return { rows, locked, store, processReceipt, listUnprocessed };
}

const silence = <T,>(fn: () => Promise<T>) => {
  const original = console.error;
  console.error = () => {};
  return fn().finally(() => {
    console.error = original;
  });
};

test("recordReceipt: 記録・重複(処理済みか)、provider と eventId は空にできない", async () => {
  const { store } = fakeTable();
  const receipts = createReceipts({ store });
  assert.deepEqual(await receipts.recordReceipt({ provider: "connection:line", eventId: "e1", payload: {} }), { id: "r1", duplicate: false, processed: false });
  await receipts.markProcessed("r1");
  assert.deepEqual(await receipts.recordReceipt({ provider: "connection:line", eventId: "e1", payload: {} }), { id: "r1", duplicate: true, processed: true });
  await assert.rejects(receipts.recordReceipt({ provider: "", eventId: "x", payload: {} }), /空にできない/);
  await assert.rejects(receipts.recordReceipt({ provider: "line", eventId: "", payload: {} }), /空にできない/);
});

test("processReceipt: 押さえて処理し印、処理済み・押さえられない行は skipped、投げたら印を付けず数え上限で隔離", async () => {
  const table = fakeTable();
  await table.store.insert({ provider: "messaging:email:resend", eventId: "e1", payload: { a: 1 } });
  let seen: unknown = null;
  assert.deepEqual(await table.processReceipt("r1", async (receipt) => void (seen = receipt.payload)), { status: "processed" });
  assert.deepEqual(seen, { a: 1 });
  assert.deepEqual(await table.processReceipt("r1", async () => assert.fail("処理済みは呼ばない")), { status: "skipped" });
  await table.store.insert({ provider: "messaging:email:resend", eventId: "e2", payload: {} });
  table.locked.add("r2");
  assert.deepEqual(await table.processReceipt("r2", async () => assert.fail("押さえられない行は呼ばない")), { status: "skipped" });
  table.locked.clear();
  const fail = async () => {
    throw new Error("boom");
  };
  const first = await silence(() => table.processReceipt("r2", fail));
  assert.deepEqual([first.status, first.status === "failed" && first.attempts, first.status === "failed" && first.quarantined], ["failed", 1, false]);
  await silence(() => table.processReceipt("r2", fail));
  const third = await silence(() => table.processReceipt("r2", fail));
  assert.equal(third.status === "failed" && third.quarantined, true);
  assert.equal(table.rows[1]?.processed, false);
});

test("runProviderEventReplay: 項目の頭の行だけを古い順に、失敗は 1 回の中で拾い直さず、上限で拾わない、頭の重なりは投げる", async () => {
  const table = fakeTable();
  for (const [provider, eventId] of [["connection:line", "a"], ["payment:stripe", "b"], ["messaging:email:resend", "c"], ["connection:line", "d"]]) {
    await table.store.insert({ provider: provider!, eventId: eventId!, payload: { eventId } });
  }
  const calls: string[] = [];
  const processor = (prefix: string, failOn?: string): ProviderEventProcessor => ({
    prefix,
    async process(receipt) {
      calls.push(`${prefix}${receipt.eventId}`);
      if (receipt.eventId === failOn) throw new Error("boom");
    },
  });
  let processors = [processor("connection:", "d"), processor("messaging:")];
  const replay = createReplay({ processors: async () => processors, listUnprocessed: table.listUnprocessed, processReceipt: table.processReceipt, maxAttempts: 3 });
  const result = await silence(() => replay({ budgetMs: 10_000 }));
  assert.deepEqual(calls, ["connection:a", "messaging:c", "connection:d"]);
  assert.deepEqual(result.outcomes, { processed: 2, skipped: 0, failed: 1 });
  assert.equal(table.rows.find((row) => row.eventId === "b")?.processed, false, "決済の行は流さない");
  await silence(() => replay({ budgetMs: 10_000 }));
  await silence(() => replay({ budgetMs: 10_000 }));
  calls.length = 0;
  await replay({ budgetMs: 10_000 });
  assert.deepEqual(calls, [], "上限の行は拾わない");
  processors = [processor("connection:"), processor("connection:line")];
  await assert.rejects(replay({ budgetMs: 10_000 }), /重なる/);
});
