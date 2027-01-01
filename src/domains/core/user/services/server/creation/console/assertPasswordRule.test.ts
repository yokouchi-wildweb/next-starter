// src/domains/core/user/services/server/creation/console/assertPasswordRule.test.ts
// 管理画面の作り手のパスワードの確かめ: 空は「入力してください」、決まりの外は決まりの文、どれも 400。合う値は通す
// 実行: pnpm test src/domains/core/user/services/server/creation/console/assertPasswordRule.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { DomainError } from "@/lib/errors";

import { assertPasswordRule } from "./assertPasswordRule";

const refused = (message: RegExp) => (error: unknown) => error instanceof DomainError && error.status === 400 && message.test(error.message);

test("空・無い値・短い・長い・前後の空白は 400", () => {
  for (const empty of ["", null, undefined]) assert.throws(() => assertPasswordRule(empty), refused(/^パスワードを入力してください$/));
  assert.throws(() => assertPasswordRule("short-1"), refused(/8文字以上/));
  assert.throws(() => assertPasswordRule("a".repeat(129)), refused(/128文字以内/));
  for (const spaced of [" password-1", "password-1 ", "password-1\u3000"]) assert.throws(() => assertPasswordRule(spaced), refused(/先頭と末尾に空白/));
});

test("決まりに合う値は通す(8 文字・128 文字・間の空白)", () => {
  for (const password of ["abcd-123", "a".repeat(128), "pass word 123"]) assert.doesNotThrow(() => assertPasswordRule(password));
});
