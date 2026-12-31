// src/domains/core/auth/services/server/lockout/notice.test.ts
//
// 一時のロックの知らせの送信の検査(DB・メールなし)。頼む条件は ../localLogin.lockout.test.ts。
// - 時刻は日本時間 / 同じ行の送り直しは 1 通(409 は済み)/ ほかの失敗は投げて送り箱に送り直させる
// - 届ける時に退会・メールなし・居ない人には送らない / 送り箱が閉じていれば応答の後に 1 回だけ試す
// 実行: pnpm test src/domains/core/auth/services/server/lockout/notice.test.ts
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

process.env.TZ = "UTC";

const sent: Array<{ key: string; input: { recipient: unknown; vars: Record<string, string>; idempotencyKey: string } }> = [];
const afterTasks: Array<() => Promise<unknown>> = [];
let user: { id: string; role: string; status: string; email: string | null } | null = null;
let failure: Error | null = null;

mock.module("next/server", { namedExports: { after: (task: () => Promise<unknown>) => void afterTasks.push(task) } });
mock.module("@/lib/drizzle", { namedExports: { db: { transaction: async (fn: (tx: unknown) => unknown) => fn({}) } } });
mock.module("../outboxScope", { namedExports: { enqueueInTxIfOpen: async () => null } });
mock.module("@/domains/core/user/services/server/finders/findUserById", { namedExports: { findUserById: async () => user } });
mock.module("@/domains/core/messaging/services/server", {
  namedExports: {
    messagingService: {
      sendMessage: async (definition: { key: string }, input: (typeof sent)[number]["input"]) => {
        if (failure) throw failure;
        sent.push({ key: definition.key, input });
      },
    },
  },
});

let notice: typeof import("./notice");
let handler: typeof import("@/domains/core/auth/plugs/outboxHandlers/notifyLoginLocked").handler;
let DomainError: typeof import("@/lib/errors").DomainError;
before(async () => {
  notice = await import("./notice");
  ({ handler } = await import("@/domains/core/auth/plugs/outboxHandlers/notifyLoginLocked"));
  ({ DomainError } = await import("@/lib/errors"));
});
beforeEach(() => {
  sent.length = 0;
  afterTasks.length = 0;
  failure = null;
  user = { id: "u-1", role: "user", status: "active", email: "a@example.test" };
});

const payload = { v: 1 as const, userId: "u-1", lockedAt: "2026-12-31T15:30:00.000Z", lockedUntil: "2026-12-31T15:31:00.000Z" };
const deliver = () =>
  handler.handle(handler.schema.parse(payload), { id: "job-1", attempt: 1, deps: {}, requireDep: () => assert.fail() });

test("時刻は日本時間、鍵は送り箱の行の id", async () => {
  await deliver();
  assert.deepEqual(sent, [
    {
      key: "auth.loginLocked",
      input: {
        recipient: { userId: "u-1" },
        vars: { lockedAt: "2027/1/1 0:30:00", minutes: "1", lockedUntil: "2027/1/1 0:31:00" },
        idempotencyKey: "auth.loginLocked:job-1",
      },
    },
  ]);
});

test("送信がもう在る(409)は済み、ほかの失敗は投げる", async () => {
  failure = new DomainError("duplicate", { status: 409 });
  await deliver();
  failure = new Error("db down");
  await assert.rejects(deliver(), /db down/);
});

test("届ける時に退会・メールなし・居ない人には送らない", async () => {
  const active = user!;
  for (const now of [{ ...active, status: "withdrawn" }, { ...active, email: null }, null]) {
    user = now;
    await deliver();
  }
  assert.equal(sent.length, 0);
});

test("送り箱が閉じている: 応答の後に 1 回だけ試し、失敗しても投げない", async (t) => {
  const lockedUntil = new Date(payload.lockedUntil);
  const attempt = { next: { failedLoginCount: 5, lockedUntil, lastFailedLoginAt: new Date(payload.lockedAt) } };
  await notice.notifyFirstShortLock(user as never, attempt);
  assert.deepEqual([sent.length, afterTasks.length], [0, 1]);
  await afterTasks[0]();
  assert.equal(sent.length, 1);

  const warn = t.mock.method(console, "warn", () => {});
  failure = new Error("mail down");
  await afterTasks[0]();
  assert.equal(warn.mock.callCount(), 1);
});
