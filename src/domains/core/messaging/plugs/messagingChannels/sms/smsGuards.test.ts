// SMS を送る直前の守りの検査(数えは記憶の中の偽物)
// - 許していない国は断る。間隔は番号 + 文ごと、1 日の上限は番号・利用者・全体(通分)
// - 先に読んでどれかに届いていれば 1 つも数えない。途中で断られたら間隔だけ戻す
// - 読めない・書けない・凍結中は送らない。鍵に番号と文が残らない
// 実行: pnpm test src/domains/core/messaging/plugs/messagingChannels/sms
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

import type { ConsumeRateLimitInput, RateLimitResult } from "@/domains/core/rateLimit/services/server";

import { createSmsGuards, type SmsGuardDeps, type SmsSendRequest } from "./smsGuards";
import { smsPartsOf } from "./smsText";

const NUMBER = "+15005550006";

function setup(overrides: Partial<SmsGuardDeps> = {}) {
  const counts = new Map<string, number>();
  const keyOf = ({ key }: Pick<ConsumeRateLimitInput, "key">) => `${key.scope}:${key.identifier}`;
  const answer = (input: ConsumeRateLimitInput, add: boolean): RateLimitResult => {
    const rule = input.rule as { limit: number };
    const count = counts.get(keyOf(input)) ?? 0;
    const next = count + (input.weight ?? 1);
    const allowed = next <= rule.limit;
    if (allowed && add) counts.set(keyOf(input), next);
    return { allowed, remaining: 0, resetAt: new Date(0), count };
  };
  const guards = createSmsGuards({
    config: { resendIntervalSeconds: 30, limits: { perNumberPerDay: 3, perUserPerDay: 4, totalPartsPerDay: 5 } },
    allowedCallingCodes: ["1", "81"],
    hash: (value) => createHash("sha256").update(value).digest("hex"),
    isFrozen: () => false,
    peek: async (input) => answer(input, false),
    consume: async (input) => answer(input, true),
    clear: async (input) => void counts.delete(keyOf(input)),
    ...overrides,
  });
  /** 今の数え(scope → 数の和) */
  const totals = () => {
    const sums: Record<string, number> = {};
    for (const [key, count] of counts) {
      const name = key.split(":")[0].replace("messaging.sms_", "");
      sums[name] = (sums[name] ?? 0) + count;
    }
    return sums;
  };
  return { guards, counts, totals };
}

const request = (overrides: Partial<SmsSendRequest> = {}): SmsSendRequest => ({ userId: "u1", phoneNumber: NUMBER, text: "知らせ", parts: 1, ...overrides });
const reasonOf = async (result: ReturnType<ReturnType<typeof setup>["guards"]["reserve"]>) => {
  const value = await result;
  return value.allowed ? "allowed" : `${value.kind} ${value.reason}`;
};

test("許していない国の番号は数えずに断る", async () => {
  const { guards, totals } = setup();
  assert.equal(await reasonOf(guards.reserve(request({ phoneNumber: "+447700900000" }))), "permanent sms_country_not_allowed");
  assert.deepEqual(totals(), {});
});

test("同じ番号へ同じ文は間隔の内は後回し。違う文の知らせは続けて送れる", async () => {
  const { guards, totals } = setup();
  assert.equal(await reasonOf(guards.reserve(request({ text: "必須の知らせ 1" }))), "allowed");
  assert.equal(await reasonOf(guards.reserve(request({ text: "必須の知らせ 2" }))), "allowed");
  assert.equal(await reasonOf(guards.reserve(request({ text: "必須の知らせ 1" }))), "transient sms_interval");
  assert.deepEqual(totals(), { interval: 2, number: 2, user: 2, total: 2 });
});

test("1 日の上限: 番号・利用者・全体。届いていれば 1 つも数えず、間隔より先に理由にする", async () => {
  const number = setup();
  for (const text of ["1", "2", "3"]) await number.guards.reserve(request({ text }));
  const before = number.totals();
  assert.equal(await reasonOf(number.guards.reserve(request({ text: "3" }))), "permanent sms_limit_number");
  assert.deepEqual(number.totals(), before);

  const user = setup();
  for (const i of [1, 2, 3, 4]) await user.guards.reserve(request({ phoneNumber: `+1500555000${i}` }));
  assert.equal(await reasonOf(user.guards.reserve(request({ phoneNumber: "+15005550005" }))), "permanent sms_limit_user");
});

test("全体の上限は通分で数える", async () => {
  const { guards, totals } = setup();
  assert.equal(await reasonOf(guards.reserve(request({ userId: "a", parts: 3 }))), "allowed");
  assert.equal(await reasonOf(guards.reserve(request({ userId: "b", phoneNumber: "+15005550001", parts: 3 }))), "permanent sms_limit_total");
  assert.equal(await reasonOf(guards.reserve(request({ userId: "b", phoneNumber: "+15005550001", parts: 2 }))), "allowed");
  assert.equal(totals().total, 5);
  assert.deepEqual([70, 71, 134, 135].map((length) => smsPartsOf("あ".repeat(length))), [1, 2, 2, 3]);
});

test("読んだ後に別の送信が先に数えて途中で断られたら、間隔だけ戻して送らない", async () => {
  const cleared: string[] = [];
  const { guards } = setup({
    consume: async (input) => ({ allowed: !input.key.scope.endsWith("_user"), remaining: 0, resetAt: new Date(0), count: 0 }),
    clear: async ({ key }) => void cleared.push(key.scope),
  });
  assert.equal(await reasonOf(guards.reserve(request())), "permanent sms_limit_user");
  assert.deepEqual(cleared, ["messaging.sms_interval"]);
});

test("間隔を戻すと同じ文をすぐ送れる。1 日の数えは残る。戻せなくても投げない", async () => {
  const warn = mock.method(console, "warn", () => {});
  try {
    const { guards, totals } = setup();
    const first = await guards.reserve(request());
    assert.ok(first.allowed);
    await first.releaseInterval();
    assert.deepEqual(totals(), { number: 1, user: 1, total: 1 });
    assert.equal(await reasonOf(guards.reserve(request())), "allowed");

    const broken = setup({ clear: async () => Promise.reject(new Error(NUMBER)) });
    const reserved = await broken.guards.reserve(request());
    assert.ok(reserved.allowed);
    await reserved.releaseInterval();
    assert.ok(!JSON.stringify(warn.mock.calls.map((call) => call.arguments)).includes(NUMBER));
  } finally {
    warn.mock.restore();
  }
});

test("数えを読めない・書けない・凍結中・hash を作れない時は送らない(後で送る)。ログに番号が無い", async () => {
  const warn = mock.method(console, "warn", () => {});
  const broken = async () => Promise.reject(new Error(`params: ${NUMBER}`));
  try {
    const cases: Partial<SmsGuardDeps>[] = [
      { peek: broken },
      { consume: broken },
      { isFrozen: () => true },
      {
        hash: () => {
          throw new Error("秘密が無い");
        },
      },
    ];
    for (const overrides of cases) {
      assert.equal(await reasonOf(setup(overrides).guards.reserve(request())), "transient sms_limit_check_failed");
    }
    assert.ok(!JSON.stringify(warn.mock.calls.map((call) => call.arguments)).includes(NUMBER));
  } finally {
    warn.mock.restore();
  }
});

test("数えの鍵に番号と文がそのまま残らない", async () => {
  const { guards, counts } = setup();
  await guards.reserve(request({ text: "秘密の本文" }));
  const keys = [...counts.keys()].join(" ");
  assert.ok(!keys.includes(NUMBER.slice(1)) && !keys.includes("秘密の本文"));
});
