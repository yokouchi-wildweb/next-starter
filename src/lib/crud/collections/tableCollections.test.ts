// 表の集まりの宣言の登録(./tableCollections.ts)の検査
// 実行: pnpm test src/lib/crud/collections/tableCollections.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { defineTableCollections, getTableCollections } from "./tableCollections";
import type { CrudCollectionConfig } from "./types";

test("遅延の登録: 読み込みに失敗しても覚えず、次に読み直す。読めた後は読まない", async () => {
  const table = {};
  const configs: readonly CrudCollectionConfig[] = [];
  let loads = 0;
  defineTableCollections(table, async () => {
    loads += 1;
    if (loads === 1) throw new Error("chunk");
    return configs;
  });
  await assert.rejects(getTableCollections(table), /chunk/);
  assert.equal(await getTableCollections(table), configs);
  assert.equal(await getTableCollections(table), configs);
  assert.equal(loads, 2);
  assert.equal(await getTableCollections({}), null);
});
