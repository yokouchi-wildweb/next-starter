// src/domains/core/auth/services/server/email/normalizeEmail.test.ts
// メールアドレスの正規化(DB 不要)
// 実行: pnpm test src/domains/core/auth/services/server/email/normalizeEmail.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { normalizeEmail } from "./normalizeEmail";

test("前後の空白を除き小文字にする", () => {
  assert.equal(normalizeEmail("  Taro.Yamada@Example.COM \n"), "taro.yamada@example.com");
});

test("Gmail の点と + は消さない", () => {
  assert.equal(normalizeEmail("Ta.Ro+News@Gmail.com"), "ta.ro+news@gmail.com");
});

test("NFC にそろえる(結合文字の並びも同じ値になる)", () => {
  assert.equal(normalizeEmail("é@example.com"), normalizeEmail("é@example.com"));
});

test("空白だけは空文字", () => {
  assert.equal(normalizeEmail("   "), "");
});
