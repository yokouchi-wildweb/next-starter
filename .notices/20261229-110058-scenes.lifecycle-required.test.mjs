// .notices/20261229-110058-scenes.lifecycle-required.test.mjs
// 実行: pnpm test .notices

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";

import { itemFiles, run, transformSource } from "./20261229-110058-scenes.lifecycle-required.mjs";

const HEAD = `import type { UserLifecycleItem } from "@/domains/core/user/types";\n\n`;

test("required が無い item の先頭に required: true を書く(字下げを合わせる)、2 回目は何もしない", () => {
  const source = `${HEAD}export const item: UserLifecycleItem = {\n  // 片付け\n  cleanup: { tx: async () => {} },\n};\n`;
  const once = transformSource(source);
  assert.equal(once.changed, true);
  assert.match(once.text, /= \{\n  \/\/ 片付け\n  required: true,\n  cleanup:/);
  assert.deepEqual(transformSource(once.text), { text: once.text, changed: false, stops: [] });
});

test("satisfies・1 行・空のオブジェクト", () => {
  assert.match(transformSource(`export const item = { cleanup: {} } satisfies X;\n`).text, /\{ required: true, cleanup: \{\} \}/);
  assert.match(transformSource(`export const item: X = {};\n`).text, /\{ required: true \}/);
});

test("required があれば触らない(false も)", () => {
  const source = `${HEAD}export const item: UserLifecycleItem = {\n  required: false,\n  cleanup: {},\n};\n`;
  assert.equal(transformSource(source).changed, false);
});

test("止める: オブジェクトの字面でない / spread", () => {
  assert.equal(transformSource(`export const item = makeItem();\n`).stops.length, 1);
  const spread = transformSource(`export const item = { ...base, cleanup: {} };\n`);
  assert.deepEqual([spread.changed, spread.stops.length], [false, 1]);
});

test("走らせる範囲: fork の plugs/userLifecycle だけ(上流の core・試し・別の点は外す)、apply で書く", () => {
  const root = mkdtempSync(join(tmpdir(), "lifecycle-required-"));
  try {
    const put = (rel, text) => {
      mkdirSync(dirname(join(root, rel)), { recursive: true });
      writeFileSync(join(root, rel), text);
    };
    const body = `export const item = {\n  cleanup: {},\n};\n`;
    put("src/domains/shop/plugs/userLifecycle/orders.ts", body);
    put("src/domains/shop/plugs/userLifecycle/points/index.ts", body);
    put("src/domains/shop/plugs/userLifecycle/orders.test.ts", body);
    put("src/domains/core/wallet/plugs/userLifecycle/wallet.ts", body);
    put("src/domains/shop/plugs/expiryRules/rows.ts", body);
    assert.deepEqual(itemFiles(root), ["src/domains/shop/plugs/userLifecycle/orders.ts", "src/domains/shop/plugs/userLifecycle/points/index.ts"]);
    assert.deepEqual(run(root).map((r) => r.changed), [true, true]);
    assert.equal(readFileSync(join(root, "src/domains/shop/plugs/userLifecycle/orders.ts"), "utf8"), body, "dry-run は書かない");
    run(root, { apply: true });
    assert.match(readFileSync(join(root, "src/domains/shop/plugs/userLifecycle/orders.ts"), "utf8"), /required: true,\n  cleanup/);
    assert.equal(readFileSync(join(root, "src/domains/core/wallet/plugs/userLifecycle/wallet.ts"), "utf8"), body);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
