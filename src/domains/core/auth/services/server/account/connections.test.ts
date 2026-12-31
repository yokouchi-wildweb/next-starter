// src/domains/core/auth/services/server/account/connections.test.ts
// 連携サービス(偽物の依存、DB 不要。つながりは提供元ごとに 1 つ D146): 開いた提供元を 1 行ずつ(閉じた提供元の身元は出さない D150)・
// 連携中 = 開いた用途が全部付いている・足りない用途・解除で止まる物(付いている用途の label)・表示名(showNames)・最後のログインは soleLogin・
// 解くのは本人のその提供元の身元だけ
// 実行: pnpm test src/domains/core/auth/services/server/account/connections.test.ts
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";

import { DomainError } from "@/lib/errors";

import { createAccountConnections, type OpenConnectionProvider } from "./connections";

const T1 = new Date("2026-12-01T00:00:00Z");
const T2 = new Date("2026-12-02T00:00:00Z");
const open: OpenConnectionProvider[] = [
  {
    name: "line",
    label: "LINE",
    issuer: "https://access.line.me",
    inAppBrowserUsable: true,
    uses: ["login", "notify"],
  },
  { name: "x", label: "X", issuer: "https://x.com", inAppBrowserUsable: true, uses: ["login", "api"] },
  { name: "google", label: "Google", issuer: "https://accounts.google.com", inAppBrowserUsable: false, uses: ["login"] },
];
const LABELS: Record<string, string> = { login: "ログイン", notify: "通知", api: "X への投稿" };
const state = {
  open,
  showNames: true,
  logins: ["idn-line", "idn-local"],
  removed: [] as unknown[],
};
beforeEach(() => {
  state.open = open;
  state.showNames = true;
  state.logins = ["idn-line", "idn-local"];
  state.removed = [];
});

const service = createAccountConnections({
  openProviders: () => state.open,
  labelOfUse: (use) => LABELS[use] ?? use,
  listIdentities: async () => [
    { id: "idn-local", issuer: "local", created_at: T1 },
    { id: "idn-line", issuer: "https://access.line.me", created_at: T1 },
    { id: "idn-x", issuer: "https://x.com", created_at: T2 },
    // 閉じた提供元(設定で閉・鍵が無い)の身元は行にしない
    { id: "idn-old", issuer: "https://closed.example", created_at: T2 },
  ],
  listGrants: async () => [
    { identity_id: "idn-local", use: "login", granted_at: T1 },
    { identity_id: "idn-line", use: "login", granted_at: T1 },
    { identity_id: "idn-line", use: "notify", granted_at: T2 },
    { identity_id: "idn-x", use: "api", granted_at: T2 },
    { identity_id: "idn-old", use: "login", granted_at: T2 },
  ],
  listNames: async () => [{ identity_id: "idn-line", value: "たろう", copied_at: T2 }],
  loginIdentityIds: async () => state.logins,
  showNames: () => state.showNames,
  findProvider: (name) => open.find((p) => p.name === name) ?? null,
  findIdentityOfUser: async (_userId, issuer) => (issuer === "https://x.com" ? { id: "idn-x" } : null),
  removeConnection: async (input) => void state.removed.push(input),
});

test("一覧: 開いた提供元ごとに 1 行(設定の順)。連携中・足りない用途・止まる物・表示名", async () => {
  assert.deepEqual(await service.listConnections("u1"), [
    {
      provider: "line",
      label: "LINE",
      connected: true,
      soleLogin: false,
      stops: [
        { use: "login", label: "ログイン" },
        { use: "notify", label: "通知" },
      ],
      missing: [],
      inAppBrowserUsable: true,
      displayName: "たろう",
    },
    { provider: "x", label: "X", connected: false, soleLogin: false, stops: [{ use: "api", label: "X への投稿" }], missing: ["login"], inAppBrowserUsable: true },
    { provider: "google", label: "Google", connected: false, soleLogin: false, stops: [], missing: ["login"], inAppBrowserUsable: false },
  ]);
});

test("一覧: 閉じた用途の許可も、止まる物には内部の名前でなく label で出す(足りない用途には数えない)", async () => {
  state.open = open.map((provider) => ({ ...provider, uses: provider.uses.filter((use) => use !== "notify") }));
  const [line] = await service.listConnections("u1");
  assert.deepEqual(line.stops, [
    { use: "login", label: "ログイン" },
    { use: "notify", label: "通知" },
  ]);
  assert.deepEqual(line.missing, []);
  assert.equal(line.connected, true);
});

test("一覧: showNames false は表示名を出さない・最後のログインの身元は soleLogin", async () => {
  state.showNames = false;
  state.logins = ["idn-line"];
  const [line] = await service.listConnections("u1");
  assert.equal(line.displayName, undefined);
  assert.equal(line.soleLogin, true);
});

test("解く: 本人のその提供元の身元へ、無ければ 404", async () => {
  await service.removeMyConnection({ userId: "u1", provider: "x" });
  assert.deepEqual(state.removed, [{ userId: "u1", identityId: "idn-x" }]);
  await assert.rejects(service.removeMyConnection({ userId: "u1", provider: "line" }), (e: unknown) => e instanceof DomainError && e.status === 404);
  await assert.rejects(service.removeMyConnection({ userId: "u1", provider: "nope" }), (e: unknown) => e instanceof DomainError && e.status === 404);
});
