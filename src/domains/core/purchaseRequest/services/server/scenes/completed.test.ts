// 場面『購入の完了』の検査(DB なし。偽の tx = transaction で savepoint の代わりに中を呼ぶだけ)。項目は生成の一覧の差し替えで足す(上流の項目は 0、門番が外さない domain null)。
// - 写し: label "<ドメイン>/<名前>"、order の昇順(省略 0、同じ order は一覧の順)、required はそのまま
// - 起こす: 項目は出来事と呼び手の tx を受ける / required の項目が投げれば投げる(購入の完了ごと戻る)/ 任意の項目の失敗は記録して続ける
// 実行: pnpm test src/domains/core/purchaseRequest/services/server/scenes/completed.test.ts
import assert from "node:assert/strict";
import { before, beforeEach, mock, test } from "node:test";

import type { PurchaseCompletedEvent, PurchaseCompletedItem } from "@/domains/core/purchaseRequest/types/completed";

const list: { domain: string | null; name: string; requires: readonly string[]; plug: PurchaseCompletedItem }[] = [];
mock.module("@/domains/core/purchaseRequest/extensions/purchaseRequestCompleted", { namedExports: { purchaseRequestCompleted: list } });

// .ts の試しは CJS として読まれるので頭の await は使えない → before() で import
let purchaseCompletedEntries: typeof import("./completed").purchaseCompletedEntries;
let raisePurchaseCompleted: typeof import("./completed").raisePurchaseCompleted;
before(async () => {
  ({ purchaseCompletedEntries, raisePurchaseCompleted } = await import("./completed"));
});

const calls: string[] = [];
const fakeTx = { transaction: async <T,>(fn: (inner: unknown) => Promise<T>) => fn(fakeTx) } as never;
const event = { purchaseRequest: { id: "pr-1" }, walletResult: { history: null } } as unknown as PurchaseCompletedEvent;
const item = (name: string, extra: Partial<PurchaseCompletedItem> & { fail?: boolean } = {}): PurchaseCompletedItem => ({
  required: false,
  ...extra,
  tx: async (received, tx) => {
    calls.push(`${name}:${received === event}:${tx === fakeTx}`);
    if (extra.fail) throw new Error(`${name} failed`);
  },
});
const setItems = (...items: [string, PurchaseCompletedItem][]) => {
  list.length = 0;
  items.forEach(([name, plug]) => list.push({ domain: null, name, requires: [], plug }));
};

beforeEach(() => {
  calls.length = 0;
  setItems();
});

test("写し: label と order の昇順(省略 0、同じ order は一覧の順)、required はそのまま", () => {
  const entries = purchaseCompletedEntries([
    { domain: "shop", name: "late", plug: item("late", { order: 10, required: true }) },
    { domain: null, name: "first", plug: item("first", { order: -1 }) },
    { domain: "shop", name: "a", plug: item("a") },
    { domain: "shop", name: "b", plug: item("b", { order: 0 }) },
  ]);
  assert.deepEqual(entries.map((e) => e.label), ["-/first", "shop/a", "shop/b", "shop/late"]);
  assert.deepEqual(entries.map((e) => e.item.required), [false, false, false, true]);
});

test("起こす: 項目は出来事と呼び手の tx を受ける、任意の項目の失敗は記録して続ける", async () => {
  setItems(["ng", item("ng", { fail: true })], ["ok", item("ok", { order: 1 })]);
  const original = console.error;
  const errors: string[] = [];
  console.error = (line: string) => void errors.push(String(line));
  try {
    await raisePurchaseCompleted(fakeTx, event);
  } finally {
    console.error = original;
  }
  assert.deepEqual(calls, ["ng:true:true", "ok:true:true"]);
  assert.match(errors.join("\n"), /purchaseRequest\.completed:-\/ng/);
});

test("起こす: required の項目が投げれば投げる(購入の完了ごと戻る)", async () => {
  setItems(["must", item("must", { required: true, fail: true })]);
  await assert.rejects(raisePurchaseCompleted(fakeTx, event), /must failed/);
});
