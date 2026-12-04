// パスワードの決まり(lib passwordHash の入口 "."): 長さ・先頭と末尾の空白を断り、間の空白はそのまま
// 実行: pnpm test src/lib/passwordHash/index.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { PASSWORD_SURROUNDING_SPACE_MESSAGE, passwordRuleSchema } from "./index";

test("先頭と末尾の空白(半角・全角・改行)は断る", () => {
  for (const value of [" password123", "password123 ", "　password123", "password123\n"]) {
    const result = passwordRuleSchema.safeParse(value);
    assert.equal(result.success, false, JSON.stringify(value));
    assert.equal(result.error?.errors[0]?.message, PASSWORD_SURROUNDING_SPACE_MESSAGE);
  }
});

test("間の空白は値を変えずに通す", () => {
  assert.equal(passwordRuleSchema.parse("pass word 123"), "pass word 123");
});

test("長さ: 8 文字未満・128 文字超は断る、空は入力を求める", () => {
  assert.equal(passwordRuleSchema.safeParse("short").success, false);
  assert.equal(passwordRuleSchema.safeParse("a".repeat(129)).success, false);
  assert.equal(passwordRuleSchema.safeParse("a".repeat(128)).success, true);
  assert.equal(passwordRuleSchema.safeParse(undefined).error?.errors[0]?.message, "パスワードを入力してください");
});
