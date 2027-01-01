// src/domains/core/auth/plugs/userLifecycle/providerAccount.db.test.ts
// 物理削除の節目が、以前の Firebase のアカウントの仕事を本物の身元の行から送り箱に積む実 DB テスト。DATABASE_URL が無ければ skip。
// 全部を 1 つの取引の中で行い、必ず戻す: 利用者も仕事も一度も確定しない(確定すると、同じ DB の定期処理 outbox-dispatch が取りうる)。Firebase は偽物
// 実行: pnpm test --db src/domains/core/auth/plugs/userLifecycle/providerAccount.db.test.ts

import { after, before, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { config as loadEnv } from "dotenv";

import type { DbTransaction } from "@/lib/crud/server";

const envFile = resolve(process.cwd(), process.env.ENV_FILE ?? ".env.development");
if (existsSync(envFile)) loadEnv({ path: envFile, quiet: true });

const skip = (process.env.DATABASE_URL ?? "").trim().length === 0;
const PROJECT_ID = "hard-delete-test";
const KIND = "auth.deleteFormerAccount";

const neverCalled = () => assert.fail("Firebase を呼ばない");
mock.module("@/lib/firebase/server", {
  namedExports: {
    firebaseProjectId: () => PROJECT_ID,
    isFirebaseServerConfigured: () => true,
    getServerAuth: neverCalled,
    deleteAuthUser: neverCalled,
  },
});

async function load() {
  const { db } = await import("@/lib/drizzle");
  const { and, eq } = await import("drizzle-orm");
  const { UserTable } = await import("@/domains/core/user/entities/drizzle");
  const { OutboxJobTable } = await import("@/domains/core/outbox/entities/drizzle");
  const { authBackendStatus, firebaseAccountIssuer } = await import("@/lib/authBackend/server");
  const { linkLoginIdentity } = await import("../../services/server/identity/linkLoginIdentity");
  const { item } = await import("./providerAccount");
  return { db, and, eq, UserTable, OutboxJobTable, backend: authBackendStatus as { selected: string | null }, firebaseAccountIssuer, linkLoginIdentity, item };
}
let m: Awaited<ReturnType<typeof load>>;

class Rollback extends Error {}

/** その人の以前のアカウントの仕事(tx 省略 = 確定した行だけ) */
const jobsOf = (userId: string, uid: string, tx?: DbTransaction) =>
  (tx ?? m.db)
    .select({ payload: m.OutboxJobTable.payload })
    .from(m.OutboxJobTable)
    .where(m.and(m.eq(m.OutboxJobTable.kind, KIND), m.eq(m.OutboxJobTable.idempotency_key, `${userId}:${uid}`)));

describe("物理削除で以前の Firebase のアカウントの仕事を積む(実 DB)", { skip }, () => {
  let selected: string | null;
  before(async () => {
    m = await load();
    selected = m.backend.selected;
    m.backend.selected = "local";
  });
  after(async () => {
    m.backend.selected = selected;
    await (m.db as unknown as { $client?: { end: () => Promise<void> } }).$client?.end();
  });

  for (const [label, row] of [
    ["在籍中", { status: "active" as const, deletedAt: null }],
    ["退会済み", { status: "withdrawn" as const, deletedAt: null }],
    ["論理削除済み", { status: "active" as const, deletedAt: new Date() }],
  ] as const) {
    test(`${label}の人: 行を消した後も取引の中に仕事が 1 つ在り、取引が戻れば残らない`, async () => {
      const userId = randomUUID();
      const uid = `former-${userId}`;
      await assert.rejects(
        m.db.transaction(async (raw) => {
          const tx = raw as DbTransaction;
          await tx.insert(m.UserTable).values({ id: userId, role: "user", name: `hd-${userId.slice(0, 8)}`, email: `hd-${userId}@example.com`, ...row });
          await m.linkLoginIdentity({ userId, issuer: m.firebaseAccountIssuer(PROJECT_ID), subject: uid }, tx);
          await m.item.hardDeleting?.tx?.({ userId, isDemo: false }, tx);
          await tx.delete(m.UserTable).where(m.eq(m.UserTable.id, userId));
          assert.deepEqual(await jobsOf(userId, uid, tx), [{ payload: { v: 1, uid } }]);
          throw new Rollback();
        }),
        Rollback,
      );
      assert.deepEqual(await jobsOf(userId, uid), []);
    });
  }
});
