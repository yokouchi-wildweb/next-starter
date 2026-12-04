// src/domains/core/auth/services/server/connections/reads.test.ts
// つながりの公開の読み口(偽物の依存、DB 不要): 通知の宛先・情報の入れ物の一括・鍵(期限切れは押さえて読み直して取り直し、書き戻す)
// 実行: pnpm test src/domains/core/auth/services/server/connections/reads.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

// 本物の束が読む物(門番・生成の一覧・DB)は空の偽物にする: 確かめるのは createConnectionReads に偽物を渡した物だけ
mock.module("@/featureGate", { namedExports: { gate: { plugs: () => [] } } });
mock.module("../../../extensions/connectionUses", { namedExports: { connectionUses: [] } });
mock.module("@/lib/drizzle", { namedExports: { db: {} } });

const NOW = new Date("2026-12-03T10:00:00Z");
const provider = { issuer: "https://x.example" };
type Key = { slot: string; accessToken: string; refreshToken: string | null; expiresAt: Date | null };

const state = {
  key: null as Key | null,
  lockedKey: null as Key | null,
  grant: true,
  calls: [] as string[],
};
beforeEach(() => {
  state.key = { slot: "oauth2", accessToken: "at", refreshToken: "rt", expiresAt: new Date(NOW.getTime() + 3600_000) };
  state.lockedKey = null;
  state.grant = true;
  state.calls = [];
});

let reads: ReturnType<typeof import("./reads").createConnectionReads>;
before(async () => {
  const { createConnectionReads } = await import("./reads");
  reads = createConnectionReads({
    listGrantHolders: (async (userIds: readonly string[], issuer: string, use: string) => {
      state.calls.push(`holders:${userIds.length}:${issuer}:${use}`);
      return userIds.filter((id) => id !== "u-none").map((userId) => ({ userId, subject: `S-${userId}`, providerState: { friend: true } }));
    }) as never,
    listInfosOfUsers: (async () => [
      { userId: "u1", item: "name", value: "たろう" },
      { userId: "u1", item: "preferred_username", value: "taro" },
      { userId: "u2", item: "name", value: "じろう" },
    ]) as never,
    findIdentityOfUser: async (userId) => (userId === "u1" ? { id: "idn-1" } : null),
    hasGrant: async () => state.grant,
    findUsableKey: (async (_identityId: string, _slot: string, options: { lock?: boolean } = {}) => {
      const key = options.lock ? (state.lockedKey ?? state.key) : state.key;
      if (options.lock) state.calls.push("lock");
      return key ? { id: "key-1", key } : null;
    }) as never,
    updateKeyTokens: (async (keyId: string, key: Key) => {
      state.calls.push(`update:${keyId}:${key.accessToken}:${key.refreshToken}`);
      return true;
    }) as never,
    findUseItem: (use) => (use === "api" ? ({ name: "api", keyStorage: ["oauth2"] } as never) : use === "notify" ? ({ name: "notify", keyStorage: "none" } as never) : null),
    transaction: async (fn) => fn({} as never),
    now: () => NOW,
  });
});

test("通知の宛先: 用途 notify の許可が生きている身元を一括で(重複は 1 回)", async () => {
  const recipients = await reads.listNotifyRecipients(["u1", "u1", "u-none", "u2"], provider);
  assert.deepEqual(recipients.map((r) => r.userId), ["u1", "u2"]);
  assert.deepEqual(recipients[0], { userId: "u1", subject: "S-u1", providerState: { friend: true } });
  assert.deepEqual(state.calls, ["holders:3:https://x.example:notify"]);
});

test("情報の入れ物: 利用者 → 項目 → 値", async () => {
  const infos = await reads.readInfos(["u1", "u2"], provider);
  assert.deepEqual(infos.get("u1"), { name: "たろう", preferred_username: "taro" });
  assert.deepEqual(infos.get("u2"), { name: "じろう" });
});

test("鍵: 期限内はそのまま、許可・身元・鍵の枠が無ければ null", async () => {
  const key = await reads.readKey({ userId: "u1", provider, use: "api" });
  assert.equal(key?.accessToken, "at");
  assert.deepEqual(state.calls, []);
  assert.equal(await reads.readKey({ userId: "u2", provider, use: "api" }), null);
  assert.equal(await reads.readKey({ userId: "u1", provider, use: "notify" }), null);
  state.grant = false;
  assert.equal(await reads.readKey({ userId: "u1", provider, use: "api" }), null);
});

test("鍵: 期限切れは押さえて読み直し、項目の refresh で取り直して書き戻す", async () => {
  state.key = { ...state.key!, expiresAt: new Date(NOW.getTime() + 30_000) };
  const refreshing = {
    ...provider,
    refresh: async (key: Key) => ({ ...key, accessToken: "at2", refreshToken: "rt2", expiresAt: new Date(NOW.getTime() + 7200_000) }),
  };
  const key = await reads.readKey({ userId: "u1", provider: refreshing, use: "api" });
  assert.equal(key?.accessToken, "at2");
  assert.deepEqual(state.calls, ["lock", "update:key-1:at2:rt2"]);
});

test("鍵: 押さえた時にほかが取り直し済みならそれを使う・refresh の無い項目は期限切れのまま返す・save は書き戻す", async () => {
  state.key = { ...state.key!, expiresAt: new Date(NOW.getTime() - 1000) };
  state.lockedKey = { slot: "oauth2", accessToken: "at-other", refreshToken: "rt-other", expiresAt: new Date(NOW.getTime() + 7200_000) };
  const refreshing = { ...provider, refresh: async () => assert.fail("取り直し済みなら呼ばない") };
  assert.equal((await reads.readKey({ userId: "u1", provider: refreshing, use: "api" }))?.accessToken, "at-other");
  state.calls = [];
  const plain = await reads.readKey({ userId: "u1", provider, use: "api" });
  assert.equal(plain?.accessToken, "at");
  assert.equal(await plain?.save({ accessToken: "at3", expiresAt: null }), true);
  assert.deepEqual(state.calls, ["update:key-1:at3:rt"]);
});
