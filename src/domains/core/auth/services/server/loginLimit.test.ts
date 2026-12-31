// src/domains/core/auth/services/server/loginLimit.test.ts
//
// 自前のログインの失敗の回数の制限の検査(DB なし。数え方 createRateLimit と規則の値は本物、表は偽物)。
// - 読むだけでは増えない / IP・サブネット・メールそれぞれの上限 / 上限に届いた後の 1 回も投げない
// - 断りは 429、待つ分だけを言う / メールの数だけが消える / IP が無い時は "unknown" / 鍵にメールと IP が残らない
// 実行: pnpm test src/domains/core/auth/services/server/loginLimit.test.ts
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

import type { FixedInput, RateLimitStore } from "@/domains/core/rateLimit/services/server/store";

const rows = new Map<string, { count: number; resetAt: Date }>();
let broken = false;
const read = ({ key, now, windowSeconds }: FixedInput) =>
  rows.get(key) ?? { count: 0, resetAt: new Date(now.getTime() + windowSeconds * 1000) };
const store: RateLimitStore = {
  async consumeFixed(input) {
    if (broken) throw new Error("db down");
    const row = read(input);
    if (row.count >= input.limit) return { allowed: false, ...row };
    const next = { ...row, count: row.count + 1 };
    rows.set(input.key, next);
    return { allowed: true, ...next };
  },
  async peekFixed(input) {
    const row = read(input);
    return { allowed: row.count < input.limit, ...row };
  },
  consumeSliding: () => assert.fail(),
  peekSliding: () => assert.fail(),
  async clear({ key }) {
    if (broken) throw new Error("db down");
    rows.delete(key);
  },
};

let limit: typeof import("./loginLimit");
before(async () => {
  process.env.AUTH_JWT_SECRET = "test-secret";
  const { createRateLimit } = await import("@/domains/core/rateLimit/services/server/consume");
  const { RATE_LIMIT_CONFIG } = await import("@/domains/core/rateLimit/config");
  mock.module("@/domains/core/rateLimit/services/server", { namedExports: createRateLimit({ store, categories: RATE_LIMIT_CONFIG }) });
  limit = await import("./loginLimit");
});
beforeEach(() => {
  rows.clear();
  broken = false;
});

const fail = async (times: number, source: (i: number) => { email: string; ip: string | null }) => {
  for (let i = 0; i < times; i++) await limit.countLoginFailure(source(i));
};
type Refusal = { status?: number; code?: string; message: string };
const refusal = (source: { email: string; ip: string | null }): Promise<Refusal | null> =>
  limit.assertLoginNotLimited(source).then(
    () => null,
    (error: Refusal) => error,
  );

test("読むだけでは増えない", async () => {
  for (let i = 0; i < 200; i++) await limit.assertLoginNotLimited({ email: "a@example.test", ip: "203.0.113.1" });
  assert.equal(rows.size, 0);
});

test("IP: 20 回の失敗までは通り、次から 429。ほかの IP は通る", async () => {
  const source = (i: number) => ({ email: `u${i}@example.test`, ip: "203.0.113.1" });
  await fail(19, source);
  assert.equal(await refusal(source(99)), null);
  await fail(1, () => source(19));
  const refused = await refusal(source(99));
  assert.deepEqual([refused?.status, refused?.code], [429, "login_limited"]);
  assert.equal(refused?.message, "ログインの試行回数が多すぎます。15分後にもう一度お試しください。");
  assert.equal(await refusal({ email: "u99@example.test", ip: "203.0.113.2" }), null);
});

test("サブネット: IP が散っても 100 回で止まる(IPv6 は /64)", async () => {
  await fail(100, (i) => ({ email: `u${i}@example.test`, ip: `2001:db8:1:2::${i.toString(16)}` }));
  assert.equal((await refusal({ email: "new@example.test", ip: "2001:db8:1:2:ffff::1" }))?.status, 429);
  assert.equal(await refusal({ email: "new@example.test", ip: "2001:db8:1:3::1" }), null);
});

test("メール: 送り手が散っても 20 回で止まり、待つ分は届いた上限の長い方。書き方の違いは同じメール", async () => {
  await fail(20, (i) => ({ email: "Taro@Example.test", ip: `10.0.${i}.1` }));
  assert.match((await refusal({ email: " taro@example.test ", ip: "10.1.0.1" }))?.message ?? "", /60分後/);
  await fail(20, (i) => ({ email: `u${i}@example.test`, ip: "10.2.0.1" }));
  assert.match((await refusal({ email: "taro@example.test", ip: "10.2.0.1" }))?.message ?? "", /60分後/);
});

test("消えるのはメールの数だけ", async () => {
  await fail(20, () => ({ email: "a@example.test", ip: "10.0.0.1" }));
  await limit.clearLoginFailures("A@example.test");
  assert.equal(await refusal({ email: "a@example.test", ip: "10.9.0.1" }), null);
  assert.equal((await refusal({ email: "a@example.test", ip: "10.0.0.1" }))?.status, 429);
});

test("IP が無い: 全員が同じ 1 つの IP として数わる", async () => {
  await fail(20, (i) => ({ email: `u${i}@example.test`, ip: null }));
  assert.equal((await refusal({ email: "new@example.test", ip: null }))?.status, 429);
  assert.equal(await refusal({ email: "new@example.test", ip: "10.0.0.1" }), null);
});

test("鍵にメールと IP が残らない", async () => {
  await fail(1, () => ({ email: "taro@example.test", ip: "203.0.113.45" }));
  assert.equal(rows.size, 3);
  for (const key of rows.keys()) assert.match(key, /^loginFailure(Ip|Subnet|Email):[0-9a-f]{64}$/);
});

test("上限に届いた後の 1 回も、数え・消しの失敗も投げない", async (t) => {
  const source = { email: "a@example.test", ip: "10.0.0.1" };
  await fail(21, () => source);
  broken = true;
  const warn = t.mock.method(console, "warn", () => {});
  await limit.countLoginFailure(source);
  await limit.clearLoginFailures(source.email);
  assert.equal(warn.mock.callCount(), 2);
});
