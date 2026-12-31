// src/domains/core/user/services/server/creation/console/restoreLookup.db.test.ts
// 管理画面の作成が、ソフトデリート済みの同じメールの行を拾う決まりの実 DB テスト。DATABASE_URL が無ければ skip。
// - 口 auth が local: 一般の人の作り直しは同じ users.id が戻り、新しいパスワードが自前の資格に入る
// - 管理者の作成は一般の人の行を拾わない(409)、一般の作成は管理者の行を拾わない(409)、管理者の作り直しは同じ行が戻る
// - 口 auth が local でない時は今まで通り: 一般 = 選んだ実装のアカウント(項目は偽物)、自前の身元だけの一般の行は 409
// 利用者を書いて試し、最後に消す(身元・資格・状態の履歴は利用者の行と一緒に消える。監査の行は残る)
// 実行: pnpm test --db src/domains/core/user/services/server/creation/console/restoreLookup.db.test.ts

import { after, before, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { config as loadEnv } from "dotenv";

const envFile = resolve(process.cwd(), process.env.ENV_FILE ?? ".env.development");
if (existsSync(envFile)) loadEnv({ path: envFile, quiet: true });

const skip = (process.env.DATABASE_URL ?? "").trim().length === 0;
const PASSWORD = "restore-password-2";
const userIds: string[] = [];

async function load() {
  const { db } = await import("@/lib/drizzle");
  const { eq, inArray } = await import("drizzle-orm");
  const { UserTable } = await import("@/domains/core/user/entities/drizzle");
  const { runAsSystem } = await import("@/lib/audit/server");
  const { authBackendStatus } = await import("@/lib/authBackend/server");
  const { hashPassword, verifyPassword } = await import("@/lib/passwordHash/server");
  const store = await import("@/domains/core/auth/services/server/connections/store");
  const { createAdmin } = await import("./createAdmin");
  const { createGeneralUser } = await import("./createGeneralUser");
  const { providerAccountItem } = await import("./providerAccount");
  return {
    db, eq, inArray, UserTable, runAsSystem, hashPassword, verifyPassword, store, createAdmin, createGeneralUser,
    item: providerAccountItem(),
    status: authBackendStatus as { selected: string | null },
  };
}
let m: Awaited<ReturnType<typeof load>>;

const emailOf = (id: string) => `restore-${id}@example.com`;
const nameOf = (id: string) => `rs-${id.slice(0, 8)}`;
const inputOf = (id: string) => ({ name: nameOf(id), email: emailOf(id), password: PASSWORD });
const isConflict = (error: { status?: number }) => error.status === 409;

/** ソフトデリート済みの行(own = 自前の身元と資格を持つ) */
async function makeDeleted(role: "user" | "admin", own: boolean): Promise<string> {
  const id = randomUUID();
  userIds.push(id);
  await m.db.insert(m.UserTable).values({ id, role, status: "withdrawn", name: nameOf(id), email: emailOf(id), deletedAt: new Date() });
  if (own) {
    const passwordHash = await m.hashPassword("before-password-1");
    await m.db.transaction((tx) => m.item.linkLocalAccount({ userId: id, subject: randomUUID(), passwordHash }, tx as never));
  }
  return id;
}

async function stateOf(id: string) {
  const [row] = await m.db.select({ role: m.UserTable.role, status: m.UserTable.status, deletedAt: m.UserTable.deletedAt }).from(m.UserTable).where(m.eq(m.UserTable.id, id));
  const own = (await m.store.listIdentitiesOfUser(id)).filter((identity) => identity.issuer === "local");
  const credential = own[0] ? await m.store.findPasswordCredential(own[0].id) : null;
  return { role: row.role, status: row.status, deleted: row.deletedAt !== null, own: own.length, hash: credential?.hash ?? null };
}

describe("管理画面の作成が拾うソフトデリート済みの行(実 DB)", { skip }, () => {
  let selected: string | null = null;
  before(async () => {
    m = await load();
    selected = m.status.selected;
  });
  beforeEach(() => {
    m.status.selected = "local";
  });
  after(async () => {
    m.status.selected = selected;
    if (userIds.length > 0) await m.db.delete(m.UserTable).where(m.inArray(m.UserTable.id, userIds));
    await (m.db as unknown as { $client?: { end: () => Promise<void> } }).$client?.end();
  });

  for (const role of ["user", "admin"] as const) {
    test(`local: ${role} の作り直しは同じ users.id が戻り、新しいパスワードが入る`, async () => {
      const id = await makeDeleted(role, true);
      const create = role === "admin" ? m.createAdmin : m.createGeneralUser;
      const user = await m.runAsSystem(() => create({ ...inputOf(id), role }));
      const now = await stateOf(id);
      assert.deepEqual([user.id, now.role, now.status, now.deleted, now.own], [id, role, "active", false, 1]);
      assert.equal(await m.verifyPassword(PASSWORD, now.hash as string), true);
    });
  }

  test("local: 管理者の作成は一般の人の行を拾わず 409、一般の作成は管理者の行を拾わず 409(行はそのまま)", async () => {
    const general = await makeDeleted("user", true);
    const admin = await makeDeleted("admin", true);
    const before = [await stateOf(general), await stateOf(admin)];
    await assert.rejects(m.runAsSystem(() => m.createAdmin(inputOf(general))), isConflict);
    await assert.rejects(m.runAsSystem(() => m.createGeneralUser(inputOf(admin))), isConflict);
    assert.deepEqual([await stateOf(general), await stateOf(admin)], before);
  });

  test("firebase: 一般は選んだ実装のアカウントを持つ行が戻り、自前の身元だけの行は 409", async (t) => {
    m.status.selected = "firebase";
    const held = await makeDeleted("user", false);
    const own = await makeDeleted("user", true);
    const passwords: string[] = [];
    t.mock.method(m.item, "providerAccountOf", async (userId: string) => (userId === held ? { subject: "fb" } : null));
    t.mock.method(m.item, "setPassword", async ({ userId }: { userId: string }) => {
      passwords.push(userId);
      return { intentId: null };
    });
    const user = await m.runAsSystem(() => m.createGeneralUser(inputOf(held)));
    const now = await stateOf(held);
    assert.deepEqual([user.id, now.status, now.own, passwords], [held, "active", 0, [held]]);
    await assert.rejects(m.runAsSystem(() => m.createGeneralUser(inputOf(own))), isConflict);
  });
});
