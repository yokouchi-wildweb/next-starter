// .notices/20261229-111541-scene-hooks.complete-hooks.test.mjs
// 実行: pnpm test .notices

import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";

import { itemFiles, run, transformSource } from "./20261229-111541-scene-hooks.complete-hooks.mjs";

const OLD = `import type { PurchaseCompleteHook } from "@/domains/core/purchaseRequest/services/server/hooks/purchaseCompleteHookRegistry";

// ランク特典
export const hook: PurchaseCompleteHook = {
  key: "rank_bonus",
  priority: 10,
  handler: async ({ purchaseRequest, walletResult, tx }) => {
    if (!walletResult.history) return;
    await grant(tx, purchaseRequest.user_id);
  },
};
`;
const NEW = `import type { PurchaseCompletedItem } from "@/domains/core/purchaseRequest/types/completed";

// ランク特典
export const item: PurchaseCompletedItem = {
  required: false,
  order: 10,
  tx: async ({ purchaseRequest, walletResult }, tx) => {
    if (!walletResult.history) return;
    await grant(tx, purchaseRequest.user_id);
  },
};
`;

test("hook → item: required: false、priority → order、key を消す、handler → tx(event, tx)、import も。2 回目は何もしない", () => {
  const once = transformSource(OLD);
  assert.deepEqual([once.changed, once.stops], [true, []]);
  assert.equal(once.text, NEW);
  assert.deepEqual(transformSource(once.text), { text: once.text, changed: false, stops: [] });
});

test("tx の別名・tx を読まない handler・メソッドの形・satisfies", () => {
  assert.match(transformSource(`export const hook = { key: "a", handler: async ({ purchaseRequest, tx: db }) => {} } satisfies PurchaseCompleteHook;\n`).text,
    /export const item = \{ required: false, tx: async \(\{ purchaseRequest \}, db\) => \{\} \} satisfies PurchaseCompletedItem;/);
  assert.match(transformSource(`export const hook: PurchaseCompleteHook = { key: "a", handler: async ({ purchaseRequest }) => {} };\n`).text,
    /\{ required: false, tx: async \(\{ purchaseRequest \}\) => \{\} \}/);
  assert.match(transformSource(`export const hook: PurchaseCompleteHook = {\n  key: "a",\n  async handler({ tx }) {},\n};\n`).text,
    /\{\n  required: false,\n  async tx\(_event, tx\) \{\},\n\}/);
});

test("止める: 分割代入でない引数・型の注釈・spread・字面でない・他の型・知らない鍵(そのファイルは書かない)", () => {
  const cases = [
    `export const hook = { key: "a", handler: async (params) => {} };\n`,
    `export const hook = { key: "a", handler: async ({ tx }: PurchaseCompleteHookParams) => {} };\n`,
    `export const hook = { ...base, key: "a" };\n`,
    `export const hook = makeHook();\n`,
    `import type { PurchaseCompleteHookParams } from "@/domains/core/purchaseRequest/services/server/hooks/purchaseCompleteHookRegistry";\nexport const hook = { key: "a", handler: async () => {} };\n`,
    `export const hook = { key: "a", label: "x", handler: async () => {} };\n`,
  ];
  for (const source of cases) {
    const result = transformSource(source);
    assert.deepEqual([result.changed, result.text === source, result.stops.length > 0], [false, true, true], source);
  }
});

test("走らせる範囲: fork の古い・新しいフォルダだけ(上流の core・試し・別の点は外す)、apply で書いて新しいフォルダへ移す(フォルダの項目はフォルダごと)、2 回目は何もしない", () => {
  const root = mkdtempSync(join(tmpdir(), "complete-hooks-"));
  try {
    const put = (rel, text) => {
      mkdirSync(dirname(join(root, rel)), { recursive: true });
      writeFileSync(join(root, rel), text);
    };
    const read = (rel) => readFileSync(join(root, rel), "utf8");
    put("src/domains/shop/plugs/purchaseRequestCompleteHooks/rankBonus.ts", OLD);
    put("src/domains/shop/plugs/purchaseRequestCompleteHooks/points/index.ts", OLD);
    put("src/domains/shop/plugs/purchaseRequestCompleteHooks/points/amount.ts", "export const amount = 1;\n");
    put("src/domains/shop/plugs/purchaseRequestCompleted/done.ts", NEW);
    put("src/domains/shop/plugs/purchaseRequestCompleteHooks/rankBonus.test.ts", OLD);
    put("src/domains/core/wallet/plugs/purchaseRequestCompleteHooks/x.ts", OLD);
    put("src/domains/shop/plugs/userLifecycle/rows.ts", OLD);
    assert.deepEqual(itemFiles(root), [
      "src/domains/shop/plugs/purchaseRequestCompleteHooks/points/index.ts",
      "src/domains/shop/plugs/purchaseRequestCompleteHooks/rankBonus.ts",
      "src/domains/shop/plugs/purchaseRequestCompleted/done.ts",
    ]);
    assert.deepEqual(run(root).map((r) => [r.changed, r.moved]), [
      [true, "src/domains/shop/plugs/purchaseRequestCompleted/points"],
      [true, "src/domains/shop/plugs/purchaseRequestCompleted/rankBonus.ts"],
      [false, null],
    ]);
    assert.equal(read("src/domains/shop/plugs/purchaseRequestCompleteHooks/rankBonus.ts"), OLD, "dry-run は書かない・移さない");
    run(root, { apply: true });
    assert.equal(read("src/domains/shop/plugs/purchaseRequestCompleted/rankBonus.ts"), NEW);
    assert.equal(read("src/domains/shop/plugs/purchaseRequestCompleted/points/index.ts"), NEW);
    assert.equal(read("src/domains/shop/plugs/purchaseRequestCompleted/points/amount.ts"), "export const amount = 1;\n", "フォルダごと移す");
    assert.deepEqual(readdirSync(join(root, "src/domains/shop/plugs/purchaseRequestCompleteHooks")), ["rankBonus.test.ts"], "試しは残す(空でないので古いフォルダも残る)");
    assert.equal(read("src/domains/core/wallet/plugs/purchaseRequestCompleteHooks/x.ts"), OLD);
    assert.deepEqual(run(root).map((r) => [r.changed, r.moved, r.stops.length]), [[false, null, 0], [false, null, 0], [false, null, 0]]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("移し先に同じ名前があれば止める(書かない・移さない)、空になった古いフォルダは消す", () => {
  const root = mkdtempSync(join(tmpdir(), "complete-hooks-"));
  try {
    const put = (rel, text) => {
      mkdirSync(dirname(join(root, rel)), { recursive: true });
      writeFileSync(join(root, rel), text);
    };
    put("src/domains/shop/plugs/purchaseRequestCompleteHooks/a.ts", OLD);
    put("src/domains/shop/plugs/purchaseRequestCompleted/a.ts", NEW);
    const [clash] = run(root, { apply: true }).filter((r) => r.path.includes("CompleteHooks"));
    assert.deepEqual([clash.changed, clash.moved, clash.stops.length], [false, null, 1]);
    assert.equal(readFileSync(join(root, "src/domains/shop/plugs/purchaseRequestCompleteHooks/a.ts"), "utf8"), OLD);

    put("src/domains/blog/plugs/purchaseRequestCompleteHooks/b.ts", OLD);
    run(root, { apply: true });
    assert.equal(existsSync(join(root, "src/domains/blog/plugs/purchaseRequestCompleteHooks")), false);
    assert.equal(readFileSync(join(root, "src/domains/blog/plugs/purchaseRequestCompleted/b.ts"), "utf8"), NEW);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
