// src/domains/core/auth/entities/schema.test.ts
// 本登録フォームの送信の形(SignupSubmitSchema): 規約の同意は true だけ、パスワードは省略可(券が決める)、consents は形を決めずに通す
// 実行: pnpm test src/domains/core/auth/entities/schema.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { SignupSubmitSchema } from "./schema";

const base = { name: "taro", agreeToTerms: true };

test("規約の同意は true だけ通す", () => {
  assert.equal(SignupSubmitSchema.safeParse(base).success, true);
  assert.equal(SignupSubmitSchema.safeParse({ ...base, agreeToTerms: false }).success, false);
  assert.equal(SignupSubmitSchema.safeParse({ name: "taro" }).success, false);
});

test("パスワードは省略可・8 文字以上", () => {
  assert.equal(SignupSubmitSchema.safeParse({ ...base, password: "password123" }).success, true);
  assert.equal(SignupSubmitSchema.safeParse({ ...base, password: "short" }).success, false);
});

test("consents は鍵ごとの値を形を決めずに通す(宣伝の同意は項目が確かめる)", () => {
  const parsed = SignupSubmitSchema.safeParse({ ...base, consents: { marketingConsent: true, other: { agreed: false } } });
  assert.equal(parsed.success, true);
  assert.deepEqual(parsed.data?.consents, { marketingConsent: true, other: { agreed: false } });
});
