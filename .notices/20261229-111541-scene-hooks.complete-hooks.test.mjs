// .notices/20261229-111541-scene-hooks.complete-hooks.test.mjs
// 実行: pnpm test .notices

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

test("走らせる範囲: fork の plugs/purchaseRequestCompleteHooks だけ(上流の core・試し・別の点は外す)、apply で書く", () => {
  const root = mkdtempSync(join(tmpdir(), "complete-hooks-"));
  try {
    const put = (rel, text) => {
      mkdirSync(dirname(join(root, rel)), { recursive: true });
      writeFileSync(join(root, rel), text);
    };
    put("src/domains/shop/plugs/purchaseRequestCompleteHooks/rankBonus.ts", OLD);
    put("src/domains/shop/plugs/purchaseRequestCompleteHooks/points/index.ts", OLD);
    put("src/domains/shop/plugs/purchaseRequestCompleteHooks/rankBonus.test.ts", OLD);
    put("src/domains/core/wallet/plugs/purchaseRequestCompleteHooks/x.ts", OLD);
    put("src/domains/shop/plugs/userLifecycle/rows.ts", OLD);
    assert.deepEqual(itemFiles(root), [
      "src/domains/shop/plugs/purchaseRequestCompleteHooks/points/index.ts",
      "src/domains/shop/plugs/purchaseRequestCompleteHooks/rankBonus.ts",
    ]);
    assert.deepEqual(run(root).map((r) => r.changed), [true, true]);
    assert.equal(readFileSync(join(root, "src/domains/shop/plugs/purchaseRequestCompleteHooks/rankBonus.ts"), "utf8"), OLD, "dry-run は書かない");
    run(root, { apply: true });
    assert.equal(readFileSync(join(root, "src/domains/shop/plugs/purchaseRequestCompleteHooks/rankBonus.ts"), "utf8"), NEW);
    assert.equal(readFileSync(join(root, "src/domains/core/wallet/plugs/purchaseRequestCompleteHooks/x.ts"), "utf8"), OLD);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
