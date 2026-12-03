// src/domains/core/auth/services/server/loginEntries.test.ts
//
// ログインの入口の読み手(listLoginEntries)の検査(DB なし。項目の読み手は本物の wireConnectionProviders に偽の項目、使えるログインの組は渡す)。
// - 既定の並び [] = 使えるログインの組の全部を組の順に / 名前を並べたらその名前だけをその順に、href(戻り先の符号化)・inAppBrowserUsable
// - 使える組でない名前(鍵が揃わない・設定で閉じた・用途 login でない組だけ)は黙って飛ばす / 項目でない名前は飛ばして 1 度だけ警告 / 重なりは 1 回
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

const item = (issuer: string, label: string, isConfigured?: () => boolean, inAppBrowserUsable = true): ConnectionProviderItem => ({
  issuer,
  label,
  isConfigured,
  proof: { kind: "oidc" },
  uses: ["login"],
  buildRequest: () => ({ scopes: ["openid"] }),
  keySlots: [],
  inAppBrowserUsable,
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
      { name: "google", plug: item("https://accounts.google.com", "Google", undefined, false) },
      { name: "x", plug: item("https://x.com", "X") },
      { name: "off", plug: item("https://off.example", "Off", () => false) },
    ],
  });

/** 使えるログインの組(組の一覧の順 = 設定 connections の順)。x は用途 api だけ = login の組でない */
const pairs = [
  { provider: "google", use: "login" },
  { provider: "x", use: "api" },
  { provider: "line", use: "login" },
  { provider: "line", use: "notify" },
];

test("既定の並び [] は使えるログインの組の全部を組の順に、href は戻り先を符号化して載せる", () => {
  const entries = listLoginEntries(registry(), { names: [], loginPairs: pairs, redirectTo: "/mypage?tab=a" });
  assert.deepEqual(entries, [
    {
      name: "google",
      label: "Google",
      href: "/api/auth/connections/google/start?use=login&redirect_after=%2Fmypage%3Ftab%3Da",
      inAppBrowserUsable: false,
    },
    { name: "line", label: "LINE", href: "/api/auth/connections/line/start?use=login&redirect_after=%2Fmypage%3Ftab%3Da", inAppBrowserUsable: true },
  ]);
  assert.deepEqual(warnings, []);
});

test("名前を並べたらその名前だけをその順に(戻り先が無ければ載せない)", () => {
  assert.deepEqual(
    listLoginEntries(registry(), { names: ["line", "google"], loginPairs: pairs }).map((e) => e.href),
    ["/api/auth/connections/line/start?use=login", "/api/auth/connections/google/start?use=login"],
  );
});

test("使える組でない名前は黙って飛ばし、項目でない名前は飛ばして 1 度だけ警告する。重なった名前は 1 回", () => {
  const entries = listLoginEntries(registry(), { names: ["off", "x", "typo", "line", "line", "typo"], loginPairs: pairs });
  assert.deepEqual(entries.map((e) => e.name), ["line"]);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /"typo"/);
  listLoginEntries(registry(), { names: ["typo"], loginPairs: pairs });
  assert.equal(warnings.length, 1, "同じ名前は 2 度目から出さない");
});

test("既定の並びは authConfig.loginEntries(fork の値でも通るよう、同じ並びを渡した時と比べる。上流の既定 [] は持ち主の defaults)", async () => {
  const { authConfig, authConfigDef } = await import("@/domains/core/auth/config");
  assert.deepEqual(
    listLoginEntries(registry(), { loginPairs: pairs }),
    listLoginEntries(registry(), { names: authConfig.loginEntries, loginPairs: pairs }),
  );
  assert.deepEqual(authConfigDef.defaults.loginEntries, []);
});
