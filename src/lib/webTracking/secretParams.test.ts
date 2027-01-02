// src/lib/webTracking/secretParams.test.ts
// URL から鍵の引数を消す関数の検査
import { test } from "node:test";
import assert from "node:assert/strict";

import { stripSecretParams } from "./secretParams";

const names = ["t", "token", "code"];
const strip = (url: string) => stripSecretParams(url, names);

test("鍵の引数を丸ごと消し、ほかの引数と # の後は残す", () => {
  assert.deepEqual(strip("/auth/continue?t=abc&k=signup"), { url: "/auth/continue?k=signup", found: true });
  assert.deepEqual(strip("https://a.test/unsubscribe?token=abc#top"), { url: "https://a.test/unsubscribe#top", found: true });
  assert.deepEqual(strip("/x?code=1&code=2&p=3"), { url: "/x?p=3", found: true });
});

test("鍵が無ければ元の字のまま(符号化も変えない)", () => {
  for (const url of ["/a", "/a?q=%E3%81%82%20b&p=2", "/a?title=x&tokens=1&promo_code=2", "/a#?t=1", ""]) {
    assert.deepEqual(strip(url), { url, found: false }, url);
  }
});

test("値の中に入った URL(戻り先)が鍵を持てば、その引数を消す。2 重の符号化も見る", () => {
  const inner = encodeURIComponent("/device-approve?code=SECRET");
  assert.deepEqual(strip(`/login?next=${inner}&p=1`), { url: "/login?p=1", found: true });
  assert.deepEqual(strip(`/login?next=${encodeURIComponent(inner)}`), { url: "/login", found: true });
  assert.equal(strip(`/login?next=${encodeURIComponent("/items?page=2")}`).found, false);
  assert.equal(strip("/login?next=%25E0%25").found, false, "壊れた符号化で投げない");
});
