// src/lib/authBackend/connectionProviders/registry.test.ts
//
// 提供元の項目の読み手(wireConnectionProviders)の検査: 名前・issuer で引く・並び・設定の揃わない項目を出さない(呼ぶたびに尋ねる)・isKnown・
// issuer の重なりと証しの無い login で投げる
// 実行: pnpm test src/lib/authBackend/connectionProviders/registry.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { wireConnectionProviders } from "./registry";
import type { ConnectionProviderItem } from "./types";

const item = (issuer: string, overrides: Partial<ConnectionProviderItem> = {}): ConnectionProviderItem => ({
  issuer,
  label: issuer,
  proof: { kind: "oidc" },
  uses: ["login"],
  buildRequest: () => ({ scopes: ["openid"] }),
  keySlots: [],
  inAppBrowserUsable: true,
  start: { authorizationUrl: () => "https://idp.example/auth" },
  verify: async () => ({
    issuer,
    subject: "s",
    email: null,
    emailVerified: false,
    displayName: null,
    authTime: null,
    received: {},
    grantedScopes: null,
    keys: [],
  }),
  ...overrides,
});

const wire = (...entries: Array<[string, ConnectionProviderItem]>) =>
  wireConnectionProviders({ connectionProviders: entries.map(([name, plug]) => ({ name, plug })) });

test("名前・issuer で引き、並びは一覧の順。無い名前は null", () => {
  const registry = wire(["a", item("https://a")], ["b", item("https://b")]);
  assert.deepEqual(registry.list().map((p) => p.name), ["a", "b"]);
  assert.equal(registry.find("b")?.issuer, "https://b");
  assert.equal(registry.findByIssuer("https://a")?.name, "a");
  assert.equal(registry.find("c"), null);
  assert.equal(registry.findByIssuer("https://c"), null);
});

test("isConfigured が false の項目は list / find / findByIssuer に出ない(呼ぶたびに尋ねる)", () => {
  let configured = false;
  const registry = wire(["a", item("https://a", { isConfigured: () => configured })], ["b", item("https://b")]);
  assert.deepEqual(registry.list().map((p) => p.name), ["b"]);
  assert.equal(registry.find("a"), null);
  assert.equal(registry.findByIssuer("https://a"), null);
  assert.equal(registry.isKnown("a"), true, "設定に依らず結んだ項目");
  assert.equal(registry.isKnown("zzz"), false);
  configured = true;
  assert.deepEqual(registry.list().map((p) => p.name), ["a", "b"]);
  assert.equal(registry.find("a")?.name, "a");
});

test("2 つの項目が同じ issuer を名乗れば投げる", () => {
  assert.throws(() => wire(["a", item("https://x")], ["b", item("https://x")]), /同じ issuer/);
});

test("証しの無い項目は用途 login を並べられない(ほかの用途だけなら通る)", () => {
  assert.throws(() => wire(["a", item("https://a", { proof: null, uses: ["login", "notify"] })]), /証し/);
  assert.equal(wire(["a", item("https://a", { proof: null, uses: ["notify"] })]).find("a")?.name, "a");
});

test("findWebhook・listWebhooks: webhook の在る項目だけ、webhook の設定で出し入れ、ログインの設定には依らない", () => {
  let webhookReady = true;
  const webhook = { isConfigured: () => webhookReady, verify: () => true, decode: () => [] };
  const registry = wire(
    ["a", item("https://a", { webhook, isConfigured: () => false })],
    ["b", item("https://b")],
  );
  assert.equal(registry.find("a"), null, "ログインの設定が無い項目は find に出ない");
  assert.equal(registry.findWebhook("a")?.name, "a", "webhook の設定が揃えば受けられる");
  assert.equal(registry.findWebhook("b"), null, "webhook の無い項目は null");
  assert.equal(registry.findWebhook("zzz"), null);
  assert.deepEqual(registry.listWebhooks().map((p) => p.name), ["a"]);
  webhookReady = false;
  assert.equal(registry.findWebhook("a"), null);
  assert.deepEqual(registry.listWebhooks(), []);
});
