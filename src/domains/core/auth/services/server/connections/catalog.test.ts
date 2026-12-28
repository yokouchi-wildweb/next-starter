// src/domains/core/auth/services/server/connections/catalog.ts の検査。
// - 偽の提供元と用途: 片方だけが要求を作る・両方なら投げる・どちらも無い enabled の組は投げる・渡っていない提供元 / 用途は unresolved・info の既定
// - 本物の一覧(提供元の項目の生成物の全部・用途の項目の生成物の全部・合成した設定 connections)で投げない(どの段でも。
//   生成器が提供元の項目の中身を読めない代わりに、この試しが「生成で止まる」の役をする。/sluice の試しで落ちる)
// - 上流の値(unresolved が空・line / google / x の組・x の login は既定で閉)は Tier1 だけ(fork は設定 connections を自分の値にする、fork_values)
// 実行: pnpm test src/domains/core/auth/services/server/connections/catalog.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";

import { isTier1Repo } from "@/lib/forkOwnership/node.mjs";

import type { ConnectionUseItem } from "@/domains/core/auth/types";

let buildConnectionCatalog: typeof import("./catalog").buildConnectionCatalog;
let ConnectionCatalogError: typeof import("./catalog").ConnectionCatalogError;
before(async () => {
  ({ buildConnectionCatalog, ConnectionCatalogError } = await import("./catalog"));
});

const provider = (name: string, uses: string[]) => ({
  name,
  uses,
  buildRequest: (use: string) => ({ scopes: [`${name}:${use}`] }),
});
const useItem = (name: string, extra: Partial<ConnectionUseItem> = {}): ConnectionUseItem => ({
  name,
  infoAsked: ["name"],
  keyStorage: "none",
  granted: async () => {},
  removed: async () => {},
  ...extra,
});

test("提供元が並べる用途は提供元が作り、用途の requests の組は用途が作る。info は設定か infoAsked", () => {
  const catalog = buildConnectionCatalog({
    providers: [provider("p1", ["login"]), provider("p2", [])],
    uses: [useItem("login"), useItem("calendar", { requests: { p2: { scopes: ["cal"] } } })],
    connections: { p1: { login: { enabled: true, info: ["email"] } }, p2: { calendar: { enabled: true }, login: { enabled: false } } },
  });
  assert.deepEqual(
    catalog.pairs.map((pair) => [pair.provider, pair.use, pair.builtBy, pair.request.scopes, pair.info]),
    [
      ["p1", "login", "provider", ["p1:login"], ["email"]],
      ["p2", "calendar", "use", ["cal"], ["name"]],
    ],
  );
  assert.equal(catalog.find("p2", "login"), null, "設定で閉の組は無い");
  assert.equal(catalog.usesOf("p1").length, 1);
});

test("両方が作る組は投げる、enabled なのにどちらも作らない組は投げる", () => {
  assert.throws(
    () => buildConnectionCatalog({ providers: [provider("p1", ["login"])], uses: [useItem("login", { requests: { p1: { scopes: [] } } })], connections: {} }),
    ConnectionCatalogError,
  );
  assert.throws(
    () => buildConnectionCatalog({ providers: [provider("p1", [])], uses: [useItem("login")], connections: { p1: { login: { enabled: true } } } }),
    /要求を作る側が無い/,
  );
});

test("1 回の許可の要求(requestOf): 範囲は和(先に出た順)・値は鍵ごと。同じ鍵に違う値の組があれば一覧を作る時に投げる", () => {
  const withParams = (name: string, uses: Record<string, { scopes: string[]; params?: Record<string, string> }>) => ({
    name,
    uses: Object.keys(uses),
    buildRequest: (use: string) => uses[use],
  });
  const catalog = buildConnectionCatalog({
    providers: [withParams("p1", { login: { scopes: ["openid", "profile", "email"] }, notify: { scopes: ["openid", "profile"], params: { bot_prompt: "aggressive" } } })],
    uses: [useItem("login"), useItem("notify")],
    connections: { p1: { login: { enabled: true }, notify: { enabled: true } } },
  });
  assert.deepEqual(catalog.requestOf("p1", ["login", "notify"]), { scopes: ["openid", "profile", "email"], params: { bot_prompt: "aggressive" } });
  assert.deepEqual(catalog.requestOf("p1", ["login"]), { scopes: ["openid", "profile", "email"] });
  assert.deepEqual(catalog.requestOf("p1", ["notify"]), { scopes: ["openid", "profile"], params: { bot_prompt: "aggressive" } });
  assert.throws(
    () =>
      buildConnectionCatalog({
        providers: [withParams("p1", { login: { scopes: ["a"], params: { prompt: "consent" } }, notify: { scopes: ["b"], params: { prompt: "none" } } })],
        uses: [useItem("login"), useItem("notify")],
        connections: { p1: { login: { enabled: true }, notify: { enabled: true } } },
      }),
    (error: unknown) => error instanceof ConnectionCatalogError && /prompt/.test(String(error)),
  );
});

test("渡っていない提供元(鍵が無い)・用途(閉じたドメイン)の組は飛ばして unresolved に出す", () => {
  const catalog = buildConnectionCatalog({
    providers: [provider("p1", ["login"])],
    uses: [useItem("login")],
    connections: { p1: { notify: { enabled: true } }, gone: { login: { enabled: true } } },
  });
  assert.deepEqual(catalog.pairs, []);
  assert.deepEqual(catalog.unresolved, [
    { provider: "p1", use: "notify", missing: "use" },
    { provider: "gone", use: "login", missing: "provider" },
  ]);
});

/** 上流の値を見るのは Tier1 だけ(fork は設定 connections・提供元の項目を自分の値にする) */
const tier1Only = { skip: isTier1Repo(resolve(import.meta.dirname, "../../../../../../..")) ? false : "fork は connections を自分の値にするので、上流の値は見ない(Tier1 だけ)" };

const realCatalog = async () => {
  // 提供元の項目の生成物は wiring にある(ドメインの本体は読まない。この試しだけが全部の項目に当てるために読む)
  const { connectionProviders } = await import("@/wiring/authBackend");
  const { connectionUses } = await import("../../../extensions/connectionUses");
  const { authConfig } = await import("../../../config");
  const catalog = buildConnectionCatalog({
    providers: connectionProviders.map((entry) => ({ ...entry.plug, name: entry.name })),
    uses: connectionUses.map((entry) => entry.plug),
    connections: authConfig.connections,
  });
  return { catalog, connectionUses };
};

test("本物の一覧と合成した設定: 投げず、用途の name はファイル名", async () => {
  const { connectionUses } = await realCatalog();
  for (const entry of connectionUses) assert.equal(entry.plug.name, entry.name, "用途の name はファイル名");
});

test("上流の値: unresolved が空、設定の組はどれも組になる", tier1Only, async () => {
  const { catalog } = await realCatalog();
  assert.deepEqual(catalog.unresolved, []);
  assert.ok(catalog.find("line", "login") && catalog.find("line", "notify") && catalog.find("x", "api") && catalog.find("google", "login"));
  assert.equal(catalog.find("x", "login"), null, "x の login は既定で閉");
});
