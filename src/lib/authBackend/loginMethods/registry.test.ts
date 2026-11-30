// src/lib/authBackend/loginMethods/registry.test.ts
//
// 外部ログインの項目の読み手(wireLoginMethods)の検査: 名前で引く・並び・設定の揃わない項目を出さない(呼ぶたびに尋ねる)・isKnown・issuer の重なりで投げる
// 実行: pnpm test src/lib/authBackend/loginMethods/registry.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { wireLoginMethods } from "./registry";
import type { LoginMethodItem } from "./types";

const item = (issuer: string, isConfigured?: () => boolean): LoginMethodItem => ({
  issuer,
  label: issuer,
  isConfigured,
  start: { authorizationUrl: () => "https://idp.example/auth" },
  verify: async () => ({ issuer, subject: "s", email: null, emailVerified: false, displayName: null, authTime: null }),
});

test("名前で引き、並びは一覧の順。無い名前は null", () => {
  const registry = wireLoginMethods({ loginMethods: [{ name: "a", plug: item("https://a") }, { name: "b", plug: item("https://b") }] });
  assert.deepEqual(registry.list().map((m) => m.name), ["a", "b"]);
  assert.equal(registry.find("b")?.issuer, "https://b");
  assert.equal(registry.find("c"), null);
});

test("isConfigured が false の項目は list / find に出ない(呼ぶたびに尋ねる)", () => {
  let configured = false;
  const registry = wireLoginMethods({
    loginMethods: [{ name: "a", plug: item("https://a", () => configured) }, { name: "b", plug: item("https://b") }],
  });
  assert.deepEqual(registry.list().map((m) => m.name), ["b"]);
  assert.equal(registry.find("a"), null);
  assert.equal(registry.isKnown("a"), true, "設定に依らず結んだ項目");
  assert.equal(registry.isKnown("zzz"), false);
  configured = true;
  assert.deepEqual(registry.list().map((m) => m.name), ["a", "b"]);
  assert.equal(registry.find("a")?.name, "a");
});

test("2 つの項目が同じ issuer を名乗れば投げる", () => {
  assert.throws(() => wireLoginMethods({ loginMethods: [{ name: "a", plug: item("https://x") }, { name: "b", plug: item("https://x") }] }), /同じ issuer/);
});
