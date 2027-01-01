// src/domains/core/user/services/server/phoneNumber/updateOwnPhoneNumber.test.ts
//
// 本人の電話番号を SMS なしで書く口 (updateOwnPhoneNumber) の検査 (DB なし)。base・重複の確認・rateLimit を差し替える。
// - 形式が違えば 400 / 同じ番号なら書かない / 他の利用者の番号は 409 で書かない / 書けば phoneVerifiedAt は null / null で消す(重複の確認なし)
// - 「使われている」の答えだけを利用者と IP で数え、上限に届いたら確かめずに 429 / +810… は +81… にして書く
// 実行: pnpm test src/domains/core/user/services/server/phoneNumber/updateOwnPhoneNumber.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

import { DomainError } from "@/lib/errors";

const state = {
  current: null as Record<string, unknown> | null,
  updates: [] as Record<string, unknown>[],
  checked: [] as string[],
  taken: new Set<string>(),
};

mock.module("@/domains/core/user/services/server/userBase", {
  namedExports: {
    userBase: {
      get: async () => state.current,
      update: async (_id: string, data: Record<string, unknown>) => {
        state.updates.push(data);
        return { ...state.current, ...data };
      },
    },
  },
});
mock.module("@/domains/core/user/services/server/helpers/assertPhoneAvailability", {
  namedExports: {
    assertPhoneAvailability: async ({ phoneNumber }: { phoneNumber: string }) => {
      state.checked.push(phoneNumber);
      if (state.taken.has(phoneNumber)) throw new DomainError("この電話番号は既に使用されています", { status: 409 });
    },
  },
});

const IP = "192.0.2.1";
type LimitInput = import("@/domains/core/rateLimit/services/server").ConsumeRateLimitInput;
const counts = new Map<string, number>();
const keyOf = ({ key }: LimitInput) => `${key.scope}:${key.identifier}`;
const limitOf = ({ rule }: LimitInput) => (typeof rule === "string" ? 0 : rule.limit);
mock.module("@/domains/core/rateLimit/services/server", {
  namedExports: {
    peekRateLimit: async (input: LimitInput) => ({ allowed: (counts.get(keyOf(input)) ?? 0) < limitOf(input) }),
    consumeRateLimit: async (input: LimitInput) => {
      const count = (counts.get(keyOf(input)) ?? 0) + 1;
      counts.set(keyOf(input), count);
      return { allowed: count <= limitOf(input) };
    },
  },
});
process.env.AUTH_JWT_SECRET ??= "test-secret";

let updateOwnPhoneNumber: typeof import("./updateOwnPhoneNumber").updateOwnPhoneNumber;
before(async () => {
  ({ updateOwnPhoneNumber } = await import("./updateOwnPhoneNumber"));
});

const verifiedAt = new Date("2026-11-01T00:00:00Z");
beforeEach(() => {
  state.current = { id: "u1", phoneNumber: "+819011112222", phoneVerifiedAt: verifiedAt };
  state.updates.length = 0;
  state.checked.length = 0;
  state.taken.clear();
  counts.clear();
});

const statusOf = async (run: () => Promise<unknown>) => {
  try {
    await run();
    return 0;
  } catch (e) {
    assert.ok(e instanceof DomainError);
    return e.status;
  }
};

test("E.164 でない番号は 400、書かない", async () => {
  assert.equal(await statusOf(() => updateOwnPhoneNumber({ ip: IP, userId: "u1", input: { phoneNumber: "090-1111-2222" } })), 400);
  assert.equal(await statusOf(() => updateOwnPhoneNumber({ ip: IP, userId: "u1", input: {} })), 400);
  assert.deepEqual(state.updates, []);
});

test("同じ番号なら書かず、今の値を返す(認証の印は残る)", async () => {
  const result = await updateOwnPhoneNumber({ ip: IP, userId: "u1", input: { phoneNumber: "+819011112222" } });
  assert.deepEqual(result, { phoneNumber: "+819011112222", phoneVerifiedAt: verifiedAt });
  assert.deepEqual(state.updates, []);
  assert.deepEqual(state.checked, []);
});

test("他の利用者の番号は 409、書かない", async () => {
  state.taken.add("+819033334444");
  assert.equal(await statusOf(() => updateOwnPhoneNumber({ ip: IP, userId: "u1", input: { phoneNumber: "+819033334444" } })), 409);
  assert.deepEqual(state.updates, []);
});

test("新しい番号は書き、phoneVerifiedAt は null(未認証)", async () => {
  const result = await updateOwnPhoneNumber({ ip: IP, userId: "u1", input: { phoneNumber: "+819055556666" } });
  assert.deepEqual(state.checked, ["+819055556666"]);
  assert.equal(state.updates.length, 1);
  assert.equal(state.updates[0].phoneNumber, "+819055556666");
  assert.equal(state.updates[0].phoneVerifiedAt, null);
  assert.deepEqual(result, { phoneNumber: "+819055556666", phoneVerifiedAt: null });
});

test("null で番号と認証の印を消す(重複の確認はしない)", async () => {
  const result = await updateOwnPhoneNumber({ ip: IP, userId: "u1", input: { phoneNumber: null } });
  assert.deepEqual(state.checked, []);
  assert.deepEqual(result, { phoneNumber: null, phoneVerifiedAt: null });
});

test("利用者がいなければ 404", async () => {
  state.current = null;
  assert.equal(await statusOf(() => updateOwnPhoneNumber({ ip: IP, userId: "u1", input: { phoneNumber: null } })), 404);
});

test("「使われている」の答えは利用者と IP で数え、上限に届いたら空いている番号も確かめずに 429", async () => {
  state.taken.add("+819033334444");
  const write = (userId: string, phoneNumber: string, ip: string | null = IP) => statusOf(() => updateOwnPhoneNumber({ userId, input: { phoneNumber }, ip }));
  for (let at = 0; at < 10; at += 1) assert.equal(await write("u1", "+819033334444"), 409);
  state.checked.length = 0;
  assert.equal(await write("u1", "+819033334444"), 429);
  assert.equal(await write("u1", "+819055556666"), 429);
  assert.deepEqual([state.checked, state.updates], [[], []]);
  assert.ok(![...counts.keys()].some((key) => key.includes(IP)));

  // ほかの利用者は IP の上限(100)まで
  for (let at = 0; at < 90; at += 1) assert.equal(await write(`other-${at}`, "+819033334444"), 409);
  assert.equal(await write("u2", "+819033334444"), 429);
  assert.equal(await write("u2", "+819033334444", null), 409);
});

test("空いている番号・同じ番号・消すのは数えない", async () => {
  for (const phoneNumber of ["+819055556666", "+819011112222", null]) await updateOwnPhoneNumber({ userId: "u1", input: { phoneNumber }, ip: IP });
  assert.equal(counts.size, 0);
});

test("+810… は +81… にして確かめ、書く。前に +810… で保存した同じ番号は書かない", async () => {
  await updateOwnPhoneNumber({ userId: "u1", input: { phoneNumber: "+8109055556666" }, ip: IP });
  assert.deepEqual(state.checked, ["+819055556666"]);
  assert.equal(state.updates[0].phoneNumber, "+819055556666");

  state.updates.length = 0;
  state.current = { id: "u1", phoneNumber: "+8109011112222", phoneVerifiedAt: verifiedAt };
  assert.equal((await updateOwnPhoneNumber({ userId: "u1", input: { phoneNumber: "+819011112222" }, ip: IP })).phoneVerifiedAt, verifiedAt);
  assert.deepEqual(state.updates, []);
});
