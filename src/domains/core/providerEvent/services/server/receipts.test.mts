// src/domains/core/providerEvent/services/server/receipts.ts のテスト(偽の表): 記録・重複・処理済みの印・処理の失敗で印を付けない・厳しい段の記録だけ。
// 実行: pnpm test src/domains/core/providerEvent/services/server/receipts.test.mts
import assert from "node:assert/strict";
import { test } from "node:test";

import { createReceipts, type ReceiptStore } from "./receipts.ts";

function fakeStore() {
  const rows = new Map<string, { id: string; processed: boolean }>();
  let seq = 0;
  const store: ReceiptStore<never> = {
    async insert(input) {
      const key = `${input.provider}|${input.eventId}`;
      const found = rows.get(key);
      if (found) return { id: found.id, duplicate: true, processed: found.processed };
      const row = { id: `r${++seq}`, processed: false };
      rows.set(key, row);
      return { id: row.id, duplicate: false, processed: false };
    },
    async markProcessed(id) {
      for (const row of rows.values()) if (row.id === id) row.processed = true;
    },
  };
  return { store, rows };
}

const input = { provider: "line", eventId: "e1", payload: { type: "follow" } };

test("receive: 記録して処理し印を付ける。処理済みの重複は処理しない", async () => {
  const { store } = fakeStore();
  const receipts = createReceipts({ store, isStrict: () => false });
  let calls = 0;
  const first = await receipts.receive(input, async () => ++calls);
  assert.deepEqual(first, { status: "processed", receiptId: "r1", result: 1 });
  const again = await receipts.receive(input, async () => ++calls);
  assert.deepEqual(again, { status: "skipped", receiptId: "r1" });
  assert.equal(calls, 1);
});

test("receive: 処理が投げたら印を付けず、再送で処理し直す。shouldMark false も印を付けない", async () => {
  const { store } = fakeStore();
  const receipts = createReceipts({ store, isStrict: () => false });
  await assert.rejects(receipts.receive(input, async () => { throw new Error("db down"); }), /db down/);
  const retry = await receipts.receive(input, async () => "ok");
  assert.equal(retry.status, "processed");
  const other = { ...input, eventId: "e2" };
  await receipts.receive(other, async () => 500, { shouldMark: (status) => status < 500 });
  assert.equal((await receipts.receive(other, async () => 200)).status, "processed", "印の無い行は処理し直す");
});

test("receive: 厳しい段で recordOnlyWhenStrict なら記録だけ(deferred)、段が戻れば処理する。指定の無い受け口は厳しい段でも処理する", async () => {
  const { store } = fakeStore();
  let strict = true;
  const receipts = createReceipts({ store, isStrict: () => strict });
  let calls = 0;
  assert.deepEqual(await receipts.receive(input, async () => ++calls, { recordOnlyWhenStrict: true }), { status: "deferred", receiptId: "r1" });
  assert.equal(calls, 0);
  assert.equal((await receipts.receive({ ...input, provider: "payment:stripe" }, async () => ++calls)).status, "processed");
  strict = false;
  assert.equal((await receipts.receive(input, async () => ++calls, { recordOnlyWhenStrict: true })).status, "processed");
  assert.equal(calls, 2);
});

test("recordReceipt: provider と eventId は空にできない", async () => {
  const { store } = fakeStore();
  const receipts = createReceipts({ store, isStrict: () => false });
  await assert.rejects(receipts.recordReceipt({ provider: "", eventId: "x", payload: {} }), /空にできない/);
  await assert.rejects(receipts.recordReceipt({ provider: "line", eventId: "", payload: {} }), /空にできない/);
});
