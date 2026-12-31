// src/domains/core/accountLifecycle/services/server/withdraw.db.test.ts
// 退会になる道(本人の退会・管理者の論理削除・管理者の状態の変更)が全セッションを失効させ、戻った後も前のセッションが切れたままかの実 DB テスト。
// 開発 DB に一時の利用者(身元なし = 提供元の失効は積まない)を作り、終了時に消す。監査の行は残る。DATABASE_URL が無ければ skip。
// 実行: pnpm test --db src/domains/core/accountLifecycle/services/server/withdraw.db.test.ts

import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { config as loadEnv } from "dotenv";

const envFile = resolve(process.cwd(), process.env.ENV_FILE ?? ".env.development");
if (existsSync(envFile)) loadEnv({ path: envFile, quiet: true });

const skip = (process.env.DATABASE_URL ?? "").trim().length === 0;
const userIds: string[] = [];

async function load() {
  const { db, withAfterCommit } = await import("@/lib/drizzle");
  const { and, eq, inArray } = await import("drizzle-orm");
  const { UserTable } = await import("@/domains/core/user/entities/drizzle");
  const { AuditLogTable } = await import("@/domains/core/auditLog/entities/drizzle");
  const { runAsSystem } = await import("@/lib/audit/server");
  const { userService } = await import("@/domains/core/user/services/server/userService");
  const { isBeforeSessionInvalidation } = await import("@/domains/core/auth/services/server/session/invalidationBoundary");
  const { withdraw } = await import("./withdraw");
  return { db, withAfterCommit, and, eq, inArray, UserTable, AuditLogTable, runAsSystem, userService, isBeforeSessionInvalidation, withdraw };
}
let m: Awaited<ReturnType<typeof load>>;

const nameOf = (userId: string) => `wd-${userId.slice(0, 8)}`;
const emailOf = (userId: string) => `withdraw-${userId}@example.com`;

async function makeUser(): Promise<string> {
  const userId = randomUUID();
  userIds.push(userId);
  await m.db.insert(m.UserTable).values({ id: userId, role: "user", status: "active", name: nameOf(userId), email: emailOf(userId) });
  return userId;
}

async function stateOf(userId: string) {
  const [user] = await m.db
    .select({ status: m.UserTable.status, boundary: m.UserTable.sessionsInvalidatedAt })
    .from(m.UserTable)
    .where(m.eq(m.UserTable.id, userId));
  const audits = await m.db
    .select({ metadata: m.AuditLogTable.metadata })
    .from(m.AuditLogTable)
    .where(m.and(m.eq(m.AuditLogTable.targetId, userId), m.eq(m.AuditLogTable.action, "auth.session.invalidated")));
  return { ...user, reasons: audits.map((row) => (row.metadata as { reason?: string } | null)?.reason) };
}

describe("退会は全セッションを失効させる(実 DB)", { skip }, () => {
  before(async () => {
    m = await load();
  });
  after(async () => {
    if (userIds.length > 0) await m.db.delete(m.UserTable).where(m.inArray(m.UserTable.id, userIds));
    await (m.db as unknown as { $client?: { end: () => Promise<void> } }).$client?.end();
  });

  const ways: Array<[string, (userId: string) => Promise<unknown>]> = [
    ["本人の退会", (userId) => m.withdraw(userId)],
    ["管理者の論理削除", (userId) => m.userService.softDelete({ userId })],
    ["管理者の状態の変更", (userId) => m.userService.changeStatus({ userId, newStatus: "withdrawn" })],
  ];
  for (const [label, run] of ways) {
    test(`${label}: 境界時刻と監査(status_withdrawn)を 1 回書く`, async () => {
      const userId = await makeUser();
      const startedAt = Date.now();
      await m.runAsSystem(() => run(userId));
      const state = await stateOf(userId);
      assert.equal(state.status, "withdrawn");
      assert.ok(state.boundary && state.boundary.getTime() >= startedAt);
      assert.deepEqual(state.reasons, ["status_withdrawn"]);
    });
  }

  test("同じ id に戻っても境目は残る: 退会の前のセッションは切れたまま、退会と同じ秒のセッションは通る", async () => {
    const userId = await makeUser();
    await m.runAsSystem(() => m.withdraw(userId));
    const left = (await stateOf(userId)).boundary as Date;
    await m.runAsSystem(() =>
      m.withAfterCommit(undefined, (tx) =>
        m.userService.createSignupUser({
          email: emailOf(userId), name: nameOf(userId), role: "user", existingUserId: userId, signup: { entry: "signup", method: "email" }, tx,
        }),
      ),
    );
    const state = await stateOf(userId);
    assert.equal(state.status, "active");
    assert.deepEqual(state.boundary, left);
    const second = Math.floor(left.getTime() / 1000);
    assert.equal(m.isBeforeSessionInvalidation(second - 1, state.boundary), true);
    assert.equal(m.isBeforeSessionInvalidation(second, state.boundary), false);
  });
});
