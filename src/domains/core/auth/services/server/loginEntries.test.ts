// src/domains/core/auth/services/server/loginEntries.test.ts
//
// ログインの入口の読み手(listLoginEntries)の検査(DB なし。項目の読み手は本物の wireConnectionProviders に偽の項目)。
// - 並びの順・項目と Firebase の入口・href(戻り先の符号化)・重なった名前は 1 回
// - 設定の揃わない項目は黙って飛ばす(同じ名前の Firebase の入口にも落とさない)/ 知らない名前は飛ばして 1 度だけ警告
// - 同じ名前の項目は Firebase の入口に勝つ
// 実行: pnpm test src/domains/core/auth/services/server/loginEntries.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

import type { ConnectionProviderItem } from "@/lib/authBackend/points";

let listLoginEntries: typeof import("./loginEntries").listLoginEntries;
let wireConnectionProviders: typeof import("@/lib/authBackend").wireConnectionProviders;
const warnings: string[] = [];

before(async () => {
  ({ listLoginEntries } = await import("./loginEntries"));
  ({ wireConnectionProviders } = await import("@/lib/authBackend"));
});

beforeEach(() => {
  warnings.length = 0;
  mock.method(console, "warn", (message: string) => warnings.push(message));
});

const item = (issuer: string, label: string, isConfigured?: () => boolean): ConnectionProviderItem => ({
  issuer,
  label,
  isConfigured,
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
});

const registry = () =>
  wireConnectionProviders({
    connectionProviders: [
      { name: "line", plug: item("https://access.line.me", "LINE") },
      { name: "off", plug: item("https://off.example", "Off", () => false) },
    ],
  });

test("並びの順に項目と Firebase の入口、href は戻り先を符号化して載せる", () => {
  const entries = listLoginEntries(registry(), { names: ["google", "line", "twitter"], redirectTo: "/mypage?tab=a" });
  assert.deepEqual(entries, [
    {
      name: "google",
      label: "Google",
      kind: "firebase",
      href: "/signup/oauth?provider=google.com&returnTo=%2Fmypage%3Ftab%3Da",
      providerType: "google.com",
    },
    { name: "line", label: "LINE", kind: "method", href: "/api/auth/connections/line/start?use=login&redirect_after=%2Fmypage%3Ftab%3Da" },
    {
      name: "twitter",
      label: "X",
      kind: "firebase",
      href: "/signup/oauth?provider=twitter.com&returnTo=%2Fmypage%3Ftab%3Da",
      providerType: "twitter.com",
    },
  ]);
  assert.deepEqual(
    listLoginEntries(registry(), { names: ["line", "yahoo"] }).map((e) => e.href),
    ["/api/auth/connections/line/start?use=login", "/signup/oauth?provider=yahoo.com"],
  );
  assert.deepEqual(warnings, []);
});

test("設定の揃わない項目は黙って飛ばし、知らない名前は飛ばして 1 度だけ警告する。重なった名前は 1 回", () => {
  const entries = listLoginEntries(registry(), { names: ["off", "typo", "line", "line", "typo"] });
  assert.deepEqual(entries.map((e) => e.name), ["line"]);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /"typo"/);
  listLoginEntries(registry(), { names: ["typo"] });
  assert.equal(warnings.length, 1, "同じ名前は 2 度目から出さない");
});

test("同じ名前の項目は Firebase の入口に勝つ(設定が揃わなければ Firebase にも落とさない)", () => {
  const withGoogle = (configured: boolean) =>
    wireConnectionProviders({ connectionProviders: [{ name: "google", plug: item("https://accounts.google.com", "Google ID", () => configured) }] });
  assert.deepEqual(listLoginEntries(withGoogle(true), { names: ["google"] }), [
    { name: "google", label: "Google ID", kind: "method", href: "/api/auth/connections/google/start?use=login" },
  ]);
  assert.deepEqual(listLoginEntries(withGoogle(false), { names: ["google"] }), []);
});

test("既定の並びは authConfig.loginEntries(fork の値でも通るよう、同じ並びを渡した時と比べる。上流の既定 [] は持ち主の defaults)", async () => {
  const { authConfig, authConfigDef } = await import("@/domains/core/auth/config");
  assert.deepEqual(listLoginEntries(registry()), listLoginEntries(registry(), { names: authConfig.loginEntries }));
  assert.deepEqual(authConfigDef.defaults.loginEntries, []);
  assert.equal(authConfigDef.defaults.oauthFlow, "redirect");
});
