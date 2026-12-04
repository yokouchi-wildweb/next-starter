// X の API の用途の本体(偽物の auth の口、DB・X 不要)
// 実行: pnpm test src/domains/core/userXProfile/services/server/xAccount.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import type { TwitterApi } from "twitter-api-v2";

import { DomainError } from "@/lib/errors";

import { createXAccountService, X_NOT_CONNECTED_MESSAGE } from "./xAccount";

function setup() {
  const saved: unknown[] = [];
  const service = createXAccountService({
    readKey: async (userId) =>
      userId === "u1"
        ? {
            accessToken: "at-1",
            save: async (key) => {
              saved.push(key);
              return true;
            },
          }
        : null,
    subjectOf: async (userId) => (userId === "u1" || userId === "u2" ? `X-${userId}` : null),
    userIdOf: async (xUserId) => (xUserId === "X-u1" ? "u1" : null),
    infosOf: async (userIds) => new Map(userIds.filter((id) => id === "u1").map((id) => [id, { preferred_username: "taro", name: "たろう" }])),
    createClient: (accessToken) => ({ accessToken }) as unknown as TwitterApi,
  });
  return { service, saved };
}

test("findByUserId / findByXUserId: 身元の subject と情報の入れ物から(鍵は返さない)。無ければ null", async () => {
  const { service } = setup();
  assert.deepEqual(await service.findByUserId("u1"), { userId: "u1", xUserId: "X-u1", username: "taro", name: "たろう" });
  assert.deepEqual(await service.findByUserId("u2"), { userId: "u2", xUserId: "X-u2", username: null, name: null });
  assert.equal(await service.findByUserId("u3"), null);
  assert.equal((await service.findByXUserId("X-u1"))?.userId, "u1");
  assert.equal(await service.findByXUserId("X-none"), null);
});

test("getValidClient: 用途 api の鍵でクライアント、つないでいなければ 400", async () => {
  const { service } = setup();
  const { client, account } = await service.getValidClient("u1");
  assert.equal((client as unknown as { accessToken: string }).accessToken, "at-1");
  assert.equal(account.xUserId, "X-u1");
  await assert.rejects(service.getValidClient("u2"), (e: unknown) => e instanceof DomainError && e.status === 400 && e.message === X_NOT_CONNECTED_MESSAGE);
});

test("updateTokens: 鍵の save へ(ミリ秒は Date に)、つないでいなければ 400", async () => {
  const { service, saved } = setup();
  await service.updateTokens("u1", { accessToken: "at-2", refreshToken: "rt-2", expiresAt: 1_800_000_000_000 });
  assert.deepEqual(saved, [{ accessToken: "at-2", refreshToken: "rt-2", expiresAt: new Date(1_800_000_000_000) }]);
  await assert.rejects(service.updateTokens("u2", { accessToken: "a", expiresAt: null }), (e: unknown) => e instanceof DomainError && e.status === 400);
});
