// src/domains/core/user/utils/phoneNumber.test.ts
// 電話番号を 1 つの形にそろえる関数と、それを使う管理画面の検索の条件
// 実行: pnpm test src/domains/core/user/utils/phoneNumber.test.ts

import { test } from "node:test";
import assert from "node:assert/strict";

import { PhoneNumberSchema } from "../entities/phoneNumber";
import { buildAdminUserListQuery } from "./adminUserListQuery";
import { formatForDisplay, formatToE164, normalizePhoneNumber, phoneNumberForms, phoneSearchForms } from "./phoneNumber";

const ONE = "+819012345678";
const WITH_ZERO = "+8109012345678";

test("国内の 0 を残した日本の番号だけを直す", () => {
  assert.equal(normalizePhoneNumber(WITH_ZERO), ONE);
  for (const number of [ONE, "+390612345678", "+14155550100"]) assert.equal(normalizePhoneNumber(number), number);
});

test("どの書き方も同じ形になる", () => {
  for (const input of ["09012345678", "090-1234-5678", "+81 90 1234 5678", "+81 (0)90-1234-5678"]) assert.equal(formatToE164(input), ONE);
  for (const number of [ONE, WITH_ZERO]) {
    assert.equal(formatForDisplay(number), "090-1234-5678");
    assert.equal(PhoneNumberSchema.parse(number), ONE);
  }
  assert.equal(PhoneNumberSchema.safeParse("09012345678").success, false);
});

test("使用中の確かめは保存されていることのある形の全部に当てる", () => {
  for (const number of [ONE, WITH_ZERO]) assert.deepEqual(phoneNumberForms(number), [ONE, WITH_ZERO]);
  assert.deepEqual(phoneNumberForms("+390612345678"), ["+390612345678"]);
});

test("検索: 日本の番号の書き方(途中まででも)は両方の形、ほかの検索語は空", () => {
  for (const query of ["090-1234", "+81 90 1234", "+810901234"]) assert.deepEqual(phoneSearchForms(query), ["+81901234", "+810901234"]);
  for (const query of [undefined, "", "0", "00123", "5678", "taro", "0abc", "+1415"]) assert.deepEqual(phoneSearchForms(query), []);
});

test("管理画面の一覧: 番号の検索語は電話番号の列の前方一致、ほかは検索語のまま", () => {
  const phone = buildAdminUserListQuery({ category: "user" }, undefined, "090-1234");
  assert.equal(phone.searchQuery, undefined);
  const { and } = phone.where as { and: unknown[] };
  assert.deepEqual(and.at(-1), {
    or: ["+81901234", "+810901234"].map((value) => ({ field: "phoneNumber", op: "startsWith", value })),
  });
  assert.equal(buildAdminUserListQuery({ category: "user" }, undefined, "taro").searchQuery, "taro");
  assert.equal(buildAdminUserListQuery({ demo: true }, undefined, "0901").searchQuery, "0901");
});
