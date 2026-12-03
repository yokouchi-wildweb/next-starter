// src/lib/inAppBrowser/reopenMark.test.ts
//
// 開き直しの印の付け外しの検査: 付ける(既存は 1 に揃える)/ 外す(ほかの問い合わせと # は残す)/ 印が無ければ null
// 実行: pnpm test src/lib/inAppBrowser/reopenMark.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { REOPEN_PARAM, stripReopenMark, withReopenMark } from "./reopenMark";

test("印を付ける", () => {
  assert.equal(REOPEN_PARAM, "openExternalBrowser");
  assert.equal(withReopenMark("https://example.com/a?b=1#c"), "https://example.com/a?b=1&openExternalBrowser=1#c");
  assert.equal(withReopenMark("https://example.com/a?openExternalBrowser=0"), "https://example.com/a?openExternalBrowser=1");
});

test("印を外す", () => {
  assert.equal(stripReopenMark("https://example.com/a?b=1&openExternalBrowser=1#c"), "https://example.com/a?b=1#c");
  assert.equal(stripReopenMark("https://example.com/a?openExternalBrowser=1"), "https://example.com/a");
});

test("印が無ければ null", () => {
  assert.equal(stripReopenMark("https://example.com/a?b=1"), null);
  assert.equal(stripReopenMark("https://example.com/"), null);
});
