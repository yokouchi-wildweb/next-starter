// src/domains/core/auth/plugs/outboxHandlers/revokeProviderKey.test.ts
// 送り箱の処理 auth.revokeProviderKey の検査(DB・提供元なし。鍵の表の口・暗号・取引は偽物):
// 道具が無ければ保留の誤り / 行が無い・印が外れた鍵は何もしない / 提供元で取り消してから消す / 取り消しの無い項目は消すだけ / 項目が無ければ投げる
// 実行: pnpm test src/domains/core/auth/plugs/outboxHandlers/revokeProviderKey.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

const calls: string[] = [];
let key: Record<string, unknown> | null = null;

mock.module("@/domains/core/auth/services/server/connections/store", {
  namedExports: {
    findKey: async () => key,
    deleteRevokedKey: async (keyId: string, identityId: string) => void calls.push(`delete:${keyId}:${identityId}`),
  },
});
mock.module("@/lib/crypto", { namedExports: { decrypt: (value: string) => `plain(${value})` } });
mock.module("@/lib/drizzle", { namedExports: { db: { transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({}) } } });

let handler: typeof import("./revokeProviderKey").handler;
let DepsMissing: typeof import("@/domains/core/outbox/services/server").OutboxHandlerDepsMissingError;
let requireDep: typeof import("@/domains/core/outbox/services/server").requireOutboxDep;
before(async () => {
  handler = (await import("./revokeProviderKey")).handler;
  ({ OutboxHandlerDepsMissingError: DepsMissing, requireOutboxDep: requireDep } = await import("@/domains/core/outbox/services/server"));
});

beforeEach(() => {
  calls.length = 0;
  key = { id: "k1", identityId: "idn-1", slot: "oauth2", accessTokenEncrypted: "a", refreshTokenEncrypted: "r", expiresAt: null, unusableAt: new Date(), issuer: "https://x.com" };
});

const withRevoke = {
  findByIssuer: (issuer: string) =>
    issuer === "https://x.com" ? { revoke: async (k: { accessToken: string; refreshToken: string | null }) => void calls.push(`revoke:${k.accessToken}:${k.refreshToken}`) } : null,
};
const ctx = (deps: Record<string, unknown>) => ({ id: "job-1", attempt: 1, deps, requireDep: <T>(name: string) => requireDep<T>(deps, name) });
const payload = { v: 1 as const, keyId: "k1" };

test("道具が無い(押す時)= 保留の誤り", async () => {
  await assert.rejects(handler.handle(payload, ctx({})), (e: unknown) => e instanceof DepsMissing);
});

test("提供元で取り消してから消す。行が無い・印が外れた鍵は何もしない", async () => {
  await handler.handle(payload, ctx({ connectionProviders: withRevoke }));
  assert.deepEqual(calls, ["revoke:plain(a):plain(r)", "delete:k1:idn-1"]);
  calls.length = 0;
  key = null;
  await handler.handle(payload, ctx({ connectionProviders: withRevoke }));
  key = { id: "k1", unusableAt: null, issuer: "https://x.com" };
  await handler.handle(payload, ctx({ connectionProviders: withRevoke }));
  assert.deepEqual(calls, []);
});

test("取り消しの無い項目は消すだけ、項目が無ければ投げる(再試行)", async () => {
  await handler.handle(payload, ctx({ connectionProviders: { findByIssuer: () => ({}) } }));
  assert.deepEqual(calls, ["delete:k1:idn-1"]);
  await assert.rejects(handler.handle(payload, ctx({ connectionProviders: { findByIssuer: () => null } })), /提供元の項目が無い/);
});
