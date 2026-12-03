// src/domains/core/auth/services/server/account/connections.test.ts
// つないでいるアカウント(偽物の依存、DB 不要): 提供元の項目に当たる身元だけ・用途と結んだ時刻・表示名(showNames)・最後のログインは removable false・外すのは本人の身元だけ
// 実行: pnpm test src/domains/core/auth/services/server/account/connections.test.ts
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";

import { DomainError } from "@/lib/errors";

import { createAccountConnections } from "./connections";

const T1 = new Date("2026-12-01T00:00:00Z");
const T2 = new Date("2026-12-02T00:00:00Z");
const providers = [
  { name: "line", label: "LINE", issuer: "https://access.line.me" },
  { name: "x", label: "X", issuer: "https://x.com" },
];
const state = {
  showNames: true,
  logins: ["idn-line", "idn-local"],
  removed: [] as unknown[],
};
beforeEach(() => {
  state.showNames = true;
  state.logins = ["idn-line", "idn-local"];
  state.removed = [];
});

const service = createAccountConnections({
  listIdentities: async () => [
    { id: "idn-local", issuer: "local", created_at: T1 },
    { id: "idn-line", issuer: "https://access.line.me", created_at: T1 },
    { id: "idn-x", issuer: "https://x.com", created_at: T2 },
  ],
  listGrants: async () => [
    { identity_id: "idn-local", use: "login", granted_at: T1 },
    { identity_id: "idn-line", use: "login", granted_at: T1 },
    { identity_id: "idn-line", use: "notify", granted_at: T2 },
    { identity_id: "idn-x", use: "api", granted_at: T2 },
  ],
  listNames: async () => [{ identity_id: "idn-line", value: "たろう", copied_at: T2 }],
  loginIdentityIds: async () => state.logins,
  showNames: () => state.showNames,
  findProviderByIssuer: (issuer) => providers.find((p) => p.issuer === issuer) ?? null,
  findProvider: (name) => providers.find((p) => p.name === name) ?? null,
  findIdentityOfUser: async (_userId, issuer) => (issuer === "https://x.com" ? { id: "idn-x" } : null),
  removeUse: async (input) => void state.removed.push(input),
});

test("一覧: 提供元の項目の身元だけ、用途・表示名・外せるか", async () => {
  assert.deepEqual(await service.listConnections("u1"), [
    {
      provider: "line",
      label: "LINE",
      uses: [
        { name: "login", grantedAt: T1.toISOString() },
        { name: "notify", grantedAt: T2.toISOString() },
      ],
      removable: true,
      displayName: "たろう",
      copiedAt: T2.toISOString(),
    },
    { provider: "x", label: "X", uses: [{ name: "api", grantedAt: T2.toISOString() }], removable: true },
  ]);
});

test("一覧: showNames false は表示名を出さない・最後のログインの身元は removable false", async () => {
  state.showNames = false;
  state.logins = ["idn-line"];
  const [line] = await service.listConnections("u1");
  assert.equal(line.displayName, undefined);
  assert.equal(line.removable, false);
});

test("外す: 本人のその提供元の身元へ、無ければ 404", async () => {
  await service.removeMyConnectionUse({ userId: "u1", provider: "x", use: "api" });
  assert.deepEqual(state.removed, [{ userId: "u1", identityId: "idn-x", use: "api" }]);
  await assert.rejects(service.removeMyConnectionUse({ userId: "u1", provider: "line", use: "login" }), (e: unknown) => e instanceof DomainError && e.status === 404);
  await assert.rejects(service.removeMyConnectionUse({ userId: "u1", provider: "nope", use: "login" }), (e: unknown) => e instanceof DomainError && e.status === 404);
});
