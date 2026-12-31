// src/domains/core/auth/services/server/lockout/attempt.db.test.ts
// 同時に届いた試みの実 DB テスト。DATABASE_URL が無ければ skip。
// 同時の書き込みは別々の接続が要るので利用者を書いて試し、最後に消す(身元・資格・状態の履歴も。監査の行は残る)。メールは送らない
// 実行: pnpm test --db src/domains/core/auth/services/server/lockout/attempt.db.test.ts

import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { config as loadEnv } from "dotenv";

const envFile = resolve(process.cwd(), process.env.ENV_FILE ?? ".env.development");
if (existsSync(envFile)) loadEnv({ path: envFile, quiet: true });

const skip = (process.env.DATABASE_URL ?? "").trim().length === 0;
const userIds: string[] = [];

async function modules() {
  const { db } = await import("@/lib/drizzle");
  const { eq, inArray } = await import("drizzle-orm");
  const { UserTable, UserStatusHistoryTable } = await import("@/domains/core/user/entities/drizzle");
  const { AuthIdentityTable, AuthPasswordCredentialTable } = await import("@/domains/core/auth/entities/drizzle");
  return { db, eq, inArray, UserTable, UserStatusHistoryTable, AuthIdentityTable, AuthPasswordCredentialTable };
}

async function makeAccount(role: "admin" | "user", failedLoginCount = 0): Promise<{ userId: string; identityId: string }> {
  const { db, UserTable, AuthIdentityTable, AuthPasswordCredentialTable } = await modules();
  const userId = randomUUID();
  await db.insert(UserTable).values({ id: userId, role, status: "active", name: `lockout-${userId.slice(0, 8)}`, email: `lockout-${userId}@example.com` });
  userIds.push(userId);
  const [identity] = await db.insert(AuthIdentityTable).values({ user_id: userId, issuer: "local", subject: userId }).returning({ id: AuthIdentityTable.id });
  await db.insert(AuthPasswordCredentialTable).values({
    identity_id: identity.id,
    hash: "not-a-hash",
    hash_method: "argon2id",
    failed_login_count: failedLoginCount,
    last_failed_login_at: failedLoginCount > 0 ? new Date() : null,
  });
  return { userId, identityId: identity.id };
}

async function rowOf(identityId: string) {
  const { db, eq, AuthPasswordCredentialTable } = await modules();
  return (await db.select().from(AuthPasswordCredentialTable).where(eq(AuthPasswordCredentialTable.identity_id, identityId)))[0];
}

describe("同時に届いた試み(実 DB)", { skip }, () => {
  after(async () => {
    const { db, inArray, UserTable, UserStatusHistoryTable } = await modules();
    if (userIds.length > 0) {
      await db.delete(UserStatusHistoryTable).where(inArray(UserStatusHistoryTable.userId, userIds));
      await db.delete(UserTable).where(inArray(UserTable.id, userIds));
    }
    await (db as unknown as { $client?: { end: () => Promise<void> } }).$client?.end();
  });

  test("20 件が同時でも照らせるのは 5 件、数は漏れず、残りは数えずに断る", async () => {
    const { takeLoginAttempt } = await import("./attempt");
    const { identityId } = await makeAccount("user");
    const results = await Promise.all(Array.from({ length: 20 }, () => takeLoginAttempt(identityId, "user")));
    const counts = results.flatMap((result) => (result?.kind === "taken" ? [result.next.failedLoginCount] : []));
    assert.deepEqual(counts.sort(), [1, 2, 3, 4, 5]);
    assert.equal(results.filter((result) => result?.kind === "locked").length, 15);
    const row = await rowOf(identityId);
    assert.equal(row.failed_login_count, 5);
    assert.ok(row.locked_until && row.locked_until.getTime() > Date.now());
  });

  test("戻した 1 回は数もロックも前の値になる。成功は全部を消す", async () => {
    const { takeLoginAttempt, giveBackAttempt, clearAfterSuccess } = await import("./attempt");
    const { userId, identityId } = await makeAccount("user", 4);
    const attempt = await takeLoginAttempt(identityId, "user");
    assert.ok(attempt?.kind === "taken" && attempt.outcome === "short_locked");
    await giveBackAttempt(attempt);
    const back = await rowOf(identityId);
    assert.deepEqual([back.failed_login_count, back.locked_until], [4, null]);

    const again = await takeLoginAttempt(identityId, "user");
    assert.ok(again?.kind === "taken");
    await clearAfterSuccess(again, userId);
    const cleared = await rowOf(identityId);
    assert.deepEqual([cleared.failed_login_count, cleared.locked_until, cleared.last_failed_login_at], [0, null, null]);
  });

  test("永久の線は 1 件だけが取り、security_locked への移しも履歴も 1 回", async () => {
    const { takeLoginAttempt } = await import("./attempt");
    const { lockForSecurity } = await import("@/domains/core/user/services/server/wrappers/lockForSecurity");
    const { runAsSystem } = await import("@/lib/audit/server");
    const { db, eq, UserTable, UserStatusHistoryTable } = await modules();
    const { userId, identityId } = await makeAccount("admin", 14);
    const results = await Promise.all(Array.from({ length: 5 }, () => takeLoginAttempt(identityId, "admin")));
    assert.deepEqual(results.map((r) => (r?.kind === "taken" ? r.outcome : r?.kind)).sort(), ["locked", "locked", "locked", "locked", "permanent_locked"]);

    const move = () => lockForSecurity({ userId, fromStatus: "active", failedLoginCount: { before: 14, after: 15 } });
    const moved = await runAsSystem(() => Promise.all([move(), move()]));
    assert.deepEqual(moved.sort(), [false, true]);
    const [row] = await db.select({ status: UserTable.status }).from(UserTable).where(eq(UserTable.id, userId));
    assert.equal(row.status, "security_locked");
    const histories = await db.select({ trigger: UserStatusHistoryTable.trigger }).from(UserStatusHistoryTable).where(eq(UserStatusHistoryTable.userId, userId));
    assert.deepEqual(histories, [{ trigger: "security_lockout" }]);
  });
});
