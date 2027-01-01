// src/domains/core/auth/services/server/identity/createWithIdentity.db.test.ts
// 口 auth が自前(local)の時に、退会者・古い仮の行がメールの登録で戻る道の実 DB テスト。DATABASE_URL が無ければ skip。
// 同じ users.id が active に戻り、自前の身元と資格が 1 つ・新しいハッシュ・ロックなし。取引が失敗したら前の資格のまま。
// 最後のログインの方法の数え(loginIdentityIdsOfUser)が以前の土台の身元を除くことも、同じ人たちで確かめる。
// 利用者を書いて試し、最後に消す(身元・許可・資格・状態の履歴は利用者の行と一緒に消える)
// 実行: pnpm test --db src/domains/core/auth/services/server/identity/createWithIdentity.db.test.ts

import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { config as loadEnv } from "dotenv";

import type { ConnectionProviderRegistry } from "@/lib/authBackend/server";
import type { DbTransaction } from "@/lib/crud/server";

const envFile = resolve(process.cwd(), process.env.ENV_FILE ?? ".env.development");
if (existsSync(envFile)) loadEnv({ path: envFile, quiet: true });

const skip = (process.env.DATABASE_URL ?? "").trim().length === 0;
const FIREBASE = "https://securetoken.google.com/rejoin-test";
const LINE = "https://access.line.me#provider=rejoin-test";
const OLD_PASSWORD = "old-password-1";
const NEW_PASSWORD = "new-password-2";
const userIds: string[] = [];

async function load() {
  const { db, withAfterCommit } = await import("@/lib/drizzle");
  const { eq, inArray } = await import("drizzle-orm");
  const { UserTable } = await import("@/domains/core/user/entities/drizzle");
  const { runAsSystem } = await import("@/lib/audit/server");
  const { authBackendStatus } = await import("@/lib/authBackend/server");
  const { hashPassword, verifyPassword } = await import("@/lib/passwordHash/server");
  const store = await import("../connections/store");
  const { removeConnection } = await import("../connections/removeUse");
  const { createWithIdentity, prepareSignupAccount } = await import("./createWithIdentity");
  const { giveOwnCredential } = await import("./ownCredential");
  const { linkLoginIdentity } = await import("./linkLoginIdentity");
  return {
    db, withAfterCommit, eq, inArray, UserTable, runAsSystem, hashPassword, verifyPassword, store, removeConnection,
    createWithIdentity, prepareSignupAccount, giveOwnCredential, linkLoginIdentity,
    status: authBackendStatus as { selected: string | null },
  };
}
let m: Awaited<ReturnType<typeof load>>;

type Kind = "own" | "former" | "external";
const emailOf = (userId: string) => `rejoin-${userId}@example.com`;

/** 身元を持つ利用者(own = 自前の資格と掛かったロック / former = Firebase だけ / external = LINE だけ) */
async function makeUser(kinds: Kind[], status: "withdrawn" | "pending" | "active"): Promise<string> {
  const userId = randomUUID();
  userIds.push(userId);
  await m.db.insert(m.UserTable).values({ id: userId, role: "user", status, name: `rj-${userId.slice(0, 8)}`, email: emailOf(userId) });
  const hash = await m.hashPassword(OLD_PASSWORD);
  await m.db.transaction(async (raw) => {
    const tx = raw as DbTransaction;
    if (kinds.includes("former")) await m.linkLoginIdentity({ userId, issuer: FIREBASE, subject: userId }, tx);
    if (kinds.includes("external")) await m.linkLoginIdentity({ userId, issuer: LINE, subject: userId }, tx);
    if (kinds.includes("own")) {
      await m.giveOwnCredential({ userId, hash, overwrite: true }, tx);
      const own = await m.store.findIdentityOfUser(userId, "local", tx);
      await m.store.writePasswordLockState(own!.id, { failedLoginCount: 5, lockedUntil: new Date(Date.now() + 600_000), lastFailedLoginAt: new Date() }, tx);
    }
  });
  return userId;
}

/** メールの登録で戻る(本登録の送信の取引と同じ形)。fail = 戻した後に取引を失敗させる */
async function rejoin(userId: string, { fail = false, email = emailOf(userId) } = {}) {
  const account = await m.prepareSignupAccount({ email, password: NEW_PASSWORD, existingUserId: userId });
  return m.runAsSystem(() =>
    m.withAfterCommit(undefined, async (tx) => {
      const result = await m.createWithIdentity({
        email, name: `rj-${userId.slice(0, 8)}`, existingUserId: userId, signup: { entry: "signup", method: "email" }, account, tx: tx as DbTransaction,
      });
      if (fail) throw new Error("rollback");
      return result;
    }),
  );
}

async function stateOf(userId: string) {
  const [user] = await m.db.select({ status: m.UserTable.status }).from(m.UserTable).where(m.eq(m.UserTable.id, userId));
  const own = (await m.store.listIdentitiesOfUser(userId)).filter((row) => row.issuer === "local");
  return { status: user.status, own, credential: own[0] ? await m.store.findPasswordCredential(own[0].id) : null };
}

describe("自前の口で戻る人(実 DB)", { skip }, () => {
  let selected: string | null = null;
  before(async () => {
    m = await load();
    selected = m.status.selected;
    m.status.selected = "local";
  });
  after(async () => {
    m.status.selected = selected;
    if (userIds.length > 0) await m.db.delete(m.UserTable).where(m.inArray(m.UserTable.id, userIds));
    await (m.db as unknown as { $client?: { end: () => Promise<void> } }).$client?.end();
  });

  for (const [label, kinds, status] of [
    ["自前の資格を持つ退会者", ["own"], "withdrawn"],
    ["自前の資格を持つ古い仮の行", ["own"], "pending"],
    ["以前の土台の身元だけの退会者", ["former"], "withdrawn"],
    ["外部ログインだけの退会者", ["external"], "withdrawn"],
  ] as Array<[string, Kind[], "withdrawn" | "pending"]>) {
    test(`${label}: 同じ users.id が active に戻り、自前の身元と資格は 1 つ、新しいパスワードだけが合う`, async () => {
      const userId = await makeUser(kinds, status);
      const before = await stateOf(userId);
      const result = await rejoin(userId);
      const now = await stateOf(userId);
      assert.deepEqual([result.user.id, result.isNewUser, result.isRejoin, now.status], [userId, false, status === "withdrawn", "active"]);
      assert.equal(now.own.length, 1);
      assert.deepEqual(result.identity, { issuer: "local", subject: now.own[0].subject });
      if (before.own[0]) assert.equal(now.own[0].id, before.own[0].id);
      assert.equal(await m.verifyPassword(NEW_PASSWORD, now.credential?.hash), true);
      assert.equal(await m.verifyPassword(OLD_PASSWORD, now.credential?.hash), false);
      assert.deepEqual([now.credential?.failed_login_count, now.credential?.locked_until, now.credential?.last_failed_login_at], [0, null, null]);
    });
  }

  test("Gmail の点違いで戻る: 同じ users.id、メールは入力のアドレスになる", async () => {
    const userId = await makeUser(["own"], "withdrawn");
    const local = `rejoin${userId.replaceAll("-", "")}`;
    await m.db.update(m.UserTable).set({ email: `${local}@gmail.com` }).where(m.eq(m.UserTable.id, userId));
    const typed = `${local.slice(0, 6)}.${local.slice(6)}@gmail.com`;
    const result = await rejoin(userId, { email: typed });
    assert.deepEqual([result.user.id, result.isRejoin, result.user.email], [userId, true, typed]);
    assert.equal((await stateOf(userId)).own.length, 1);
  });

  test("取引が失敗したら、状態も前の資格もロックもそのまま", async () => {
    const userId = await makeUser(["own"], "withdrawn");
    const before = await stateOf(userId);
    await assert.rejects(rejoin(userId, { fail: true }), /rollback/);
    assert.deepEqual(await stateOf(userId), before);
  });

  test("同じ人の戻りが 2 つ同時に来たら 1 つだけ通り、もう 1 つは 409", async () => {
    const userId = await makeUser(["own"], "withdrawn");
    const results = await Promise.allSettled([rejoin(userId), rejoin(userId)]);
    const refused = results.filter((result) => result.status === "rejected");
    assert.equal(refused.length, 1);
    assert.equal((refused[0].reason as { status?: number }).status, 409);
    assert.equal((await stateOf(userId)).own.length, 1);
  });

  test("最後のログインの方法: 自前では以前の土台の身元を数えず LINE は外せない(409)。firebase を選べば今まで通り 2 つ", async () => {
    const userId = await makeUser(["former", "external"], "active");
    const line = await m.store.findIdentityOfUser(userId, LINE);
    assert.deepEqual(await m.store.loginIdentityIdsOfUser(userId), [line!.id]);
    const providers = { findByIssuer: () => null } as unknown as ConnectionProviderRegistry;
    await assert.rejects(
      m.runAsSystem(() => m.removeConnection({ userId, identityId: line!.id, reason: "user", providers })),
      (error: { status?: number }) => error.status === 409,
    );
    m.status.selected = "firebase";
    try {
      assert.equal((await m.store.loginIdentityIdsOfUser(userId)).length, 2);
    } finally {
      m.status.selected = "local";
    }
  });
});
