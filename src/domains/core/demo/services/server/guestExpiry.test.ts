// src/domains/core/demo/services/server/guestExpiry.test.ts
//
// ゲストのデモ利用者の期限の削除の検査(DB なし。user の公開の手順は偽物)。
// - remove: 期限を過ぎたゲストは userService.hardDelete(reason demo_guest_expired)/ もう無い・404 は消せたと数える /
//   選んだ後にログインした・ゲストでない行は残す / 1 人の失敗は failed に積んで次へ
// - 項目: 表・鍵・規則・enabled は設定の値・条件の字面にゲストの条件と COALESCE
// - 条件の TS と SQL の意味(isGuestDemoUser)
// 実行: pnpm test src/domains/core/demo/services/server/guestExpiry.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

import { PgDialect } from "drizzle-orm/pg-core";

import { DomainError } from "@/lib/errors";

const calls: string[] = [];
const rows = new Map<string, Record<string, unknown>>();
const failures = new Map<string, unknown>();

mock.module("@/domains/core/user/services/server/userService", {
  namedExports: {
    userService: {
      getWithDeleted: async (id: string) => rows.get(id) ?? null,
      hardDelete: async (input: { userId: string; reason?: string }) => {
        calls.push(`hardDelete:${input.userId}:${input.reason}`);
        const failure = failures.get(input.userId);
        if (failure) throw failure;
      },
    },
  },
});

let guestExpiry: typeof import("./guestExpiry");
let condition: typeof import("@/domains/core/demo/utils/guestDemoUser");
before(async () => {
  guestExpiry = await import("./guestExpiry");
  condition = await import("@/domains/core/demo/utils/guestDemoUser");
});

beforeEach(() => {
  calls.length = 0;
  rows.clear();
  failures.clear();
});

const now = new Date("2026-12-01T00:00:00Z");
const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
const guest = (overrides: Record<string, unknown> = {}) => ({
  isDemo: true,
  providerType: "custom",
  providerUid: "demo-user-abc",
  email: null,
  lastAuthenticatedAt: null,
  createdAt: daysAgo(30),
  ...overrides,
});

test("期限を過ぎたゲストを hardDelete、もう無い行は消せたと数える", async () => {
  rows.set("g1", guest());
  rows.set("g2", guest({ lastAuthenticatedAt: daysAgo(10) }));
  const result = await guestExpiry.removeExpiredGuestDemoUsers(["g1", "g2", "gone"], { now });
  assert.deepEqual(calls, ["hardDelete:g1:demo_guest_expired", "hardDelete:g2:demo_guest_expired"]);
  assert.deepEqual(result, { removed: 3, failed: [] });
});

test("選んだ後にログインした・ゲストでない行は残す(消せたとも失敗とも数えない)", async () => {
  rows.set("fresh", guest({ lastAuthenticatedAt: daysAgo(1) }));
  rows.set("seed", guest({ providerUid: "demo-user-u001", email: "demo@example.com" }));
  rows.set("notDemo", guest({ isDemo: false }));
  rows.set("local", guest({ providerType: "local" }));
  const result = await guestExpiry.removeExpiredGuestDemoUsers(["fresh", "seed", "notDemo", "local"], { now });
  assert.deepEqual(calls, []);
  assert.deepEqual(result, { removed: 0, failed: [] });
});

test("1 人の失敗は failed に積んで次へ、hardDelete の 404 は消せたと数える", async () => {
  rows.set("bad", guest());
  rows.set("raced", guest());
  rows.set("ok", guest());
  failures.set("bad", new Error("boom"));
  failures.set("raced", new DomainError("ユーザーが見つかりません", { status: 404 }));
  const result = await guestExpiry.removeExpiredGuestDemoUsers(["bad", "raced", "ok"], { now });
  assert.deepEqual(result, { removed: 2, failed: [{ key: "bad", error: "boom" }] });
  assert.equal(calls.length, 3);
});

test("項目: users / id / age(created_at)、enabled は設定の値、条件にゲストの条件と COALESCE、個人情報の削除ではない", async () => {
  const { rule } = await import("@/domains/core/demo/plugs/expiryRules/guestDemoUsers");
  const { demoConfig } = await import("@/domains/core/demo/config");
  const { expiryCondition, expiryRuleProblems } = await import("@/lib/cron");
  assert.equal(rule.table, "users");
  assert.equal(rule.key, "id");
  assert.equal(rule.rule.kind, "age");
  assert.equal(rule.rule.column, "created_at");
  assert.equal(rule.enabled, demoConfig.guestExpiry.enabled);
  assert.equal(rule.pii, false);
  assert.equal(rule.remove, guestExpiry.removeExpiredGuestDemoUsers);
  assert.deepEqual(expiryRuleProblems(rule), []);
  const query = new PgDialect().sqlToQuery(expiryCondition(rule, now));
  assert.match(query.sql, /is_demo = true AND provider_type = \$\d+ AND provider_uid LIKE \$\d+ AND email IS NULL/);
  assert.match(query.sql, /COALESCE\(last_authenticated_at, created_at\) < now\(\) - make_interval\(days => \$\d+\)/);
  assert.ok(query.params.includes("custom") && query.params.includes("demo-user-%"));
});

test("条件の TS: ゲストの形だけ。最後の利用は最終ログイン、無ければ作成", () => {
  assert.equal(condition.isGuestDemoUser(guest()), true);
  assert.equal(condition.isGuestDemoUser(guest({ email: "x@example.com" })), false);
  assert.equal(condition.isGuestDemoUser(guest({ providerUid: "other" })), false);
  assert.deepEqual(condition.guestLastActiveAt(guest({ lastAuthenticatedAt: daysAgo(2) })), daysAgo(2));
  assert.deepEqual(condition.guestLastActiveAt(guest()), daysAgo(30));
});
