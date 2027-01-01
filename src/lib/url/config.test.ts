// src/lib/url/config.test.ts
// アプリのベース URL の設定の上書きが効くことのテスト。実行: pnpm test src/lib/url (node:test)
import { test } from "node:test";
import assert from "node:assert/strict";

import { PLACEHOLDER_BASE_URL, urlConfigDef } from "./config";
import { isPlaceholderBaseUrl } from "./placeholderBaseUrl";

test("上書きが無ければ既定はプレースホルダー", () => {
  assert.deepEqual(urlConfigDef.compose({}), { baseUrl: "https://example.com" });
});

test("上書きの baseUrl が効く", () => {
  assert.equal(urlConfigDef.compose({ baseUrl: "https://app.example.jp" }).baseUrl, "https://app.example.jp");
});

test("見本のベース URL の見分け: 末尾の / と空白は見ない、別のホストは見本でない", () => {
  for (const url of [PLACEHOLDER_BASE_URL, `${PLACEHOLDER_BASE_URL}/`, ` ${PLACEHOLDER_BASE_URL} `]) assert.equal(isPlaceholderBaseUrl(url), true, url);
  for (const url of ["", "https://app.example.com", "https://example.com/app", "https://app.example.jp"]) assert.equal(isPlaceholderBaseUrl(url), false, url);
});
