// src/lib/scrollRestore/entryKey.test.ts
// 履歴の項目の目印(D158): navigation.currentEntry.key、無ければ URL。戻る・進むで入ったかは popstate の時に記した鍵と今の鍵で比べる
// 実行: pnpm test src/lib/scrollRestore
import { after, test } from "node:test";
import assert from "node:assert/strict";

import { currentHistoryEntryKey, isHistoryTraversal, markTraversal } from "./entryKey";

const g = globalThis as unknown as { window?: unknown };
after(() => {
  delete g.window;
});

test("server(window なし)は鍵なし・戻りでない", () => {
  delete g.window;
  assert.equal(currentHistoryEntryKey(), null);
  assert.equal(isHistoryTraversal(), false);
});

test("navigation.currentEntry.key があればそれ、無ければ URL", () => {
  g.window = { navigation: { currentEntry: { key: "k-1" } }, location: { href: "http://x/a" } };
  assert.equal(currentHistoryEntryKey(), "k-1");
  g.window = { location: { href: "http://x/a" } };
  assert.equal(currentHistoryEntryKey(), "http://x/a");
});

test("popstate で記した項目に居る間は戻り、別の項目へ移れば戻りでない", () => {
  const win = { navigation: { currentEntry: { key: "k-1" } }, location: { href: "http://x/a" } };
  g.window = win;
  assert.equal(isHistoryTraversal(), false, "最初の読み込み・リンクは戻りでない");
  markTraversal("k-1");
  assert.equal(isHistoryTraversal(), true);
  win.navigation.currentEntry.key = "k-2";
  assert.equal(isHistoryTraversal(), false);
});
