// src/utils/gmailMailbox.test.ts
// Gmail の箱の名前(DB 不要)
// 実行: pnpm test src/utils/gmailMailbox.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { gmailMailboxOf } from "./gmailMailbox";

test("Gmail は @ の前の点を除く。gmail.com と googlemail.com は同じ箱", () => {
  for (const email of ["abc@gmail.com", "a.b.c@gmail.com", "ab.c@googlemail.com"]) assert.equal(gmailMailboxOf(email), "abc", email);
});

test("+ 以降は残す(別の箱として扱う)", () => {
  assert.equal(gmailMailboxOf("a.b+x.y@gmail.com"), "ab+xy");
});

test("Gmail でない物・形の崩れた物は null", () => {
  for (const email of ["a.b@example.com", "a.b@mail.gmail.com", "a.b@gmail.com.example", "gmail.com", "", "a@b@gmail.com", "..@gmail.com"]) {
    assert.equal(gmailMailboxOf(email), null, email);
  }
});
