// src/domains/core/phoneVerification/services/server/codeStore.db.test.ts
// 確認コードの置き場の実 DB テスト。DATABASE_URL が無ければ skip。表 phone_verification_codes が無ければ失敗する(先に pnpm db:push)。
// - 条件つきの書き込みは取引の中で試し、最後に戻す(行を残さない)
// - 同時の書き込みは別々の接続が要るので、利用者を 1 人書いて試し、最後にその利用者を消す(コードの行も一緒に消える)
// 実行: pnpm test --db src/domains/core/phoneVerification/services/server/codeStore.db.test.ts

import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { config as loadEnv } from "dotenv";

import type { DbTransaction } from "@/lib/crud/server";
import type { PhoneCodeStore } from "@/lib/phoneVerificationBackend/server";

const envFile = resolve(process.cwd(), process.env.ENV_FILE ?? ".env.development");
if (existsSync(envFile)) loadEnv({ path: envFile, quiet: true });

const skip = (process.env.DATABASE_URL ?? "").trim().length === 0;

class Rollback extends Error {}

const NOW = new Date("2030-01-01T00:00:00.000Z");
const later = (milliseconds: number) => new Date(NOW.getTime() + milliseconds);
const EXPIRES_AT = later(300_000);

async function insertUser(executor: Pick<DbTransaction, "insert">): Promise<string> {
  const { UserTable } = await import("@/domains/core/user/entities/drizzle");
  const id = randomUUID();
  await executor.insert(UserTable).values({ id, role: "user", status: "active", name: `code-store-${id.slice(0, 8)}`, email: `code-store-${id}@example.com` });
  return id;
}

async function create(store: PhoneCodeStore, userId: string, createdAt = NOW): Promise<string> {
  const id = randomUUID();
  await store.create({ id, userId, numberHash: "number", codeHash: "code", triesLeft: 5, createdAt, expiresAt: EXPIRES_AT });
  return id;
}

/** 1 つの取引の中で利用者 2 人と置き場を作り、試しを走らせて戻す */
async function rolledBack(body: (ctx: { store: PhoneCodeStore; a: string; b: string }) => Promise<void>): Promise<void> {
  const { db } = await import("@/lib/drizzle");
  const { createPhoneCodeStore } = await import("./codeStore");
  await assert.rejects(
    db.transaction(async (tx) => {
      await body({ store: createPhoneCodeStore(tx), a: await insertUser(tx), b: await insertUser(tx) });
      throw new Rollback();
    }),
    (error) => error instanceof Rollback,
  );
}

describe("確認コードの置き場(実 DB)", { skip }, () => {
  after(async () => {
    const { db } = await import("@/lib/drizzle");
    await (db as unknown as { $client?: { end: () => Promise<void> } }).$client?.end();
  });

  test("書いた物をそのまま読む。知らない id は null", async () => {
    await rolledBack(async ({ store, a }) => {
      const id = await create(store, a);
      assert.deepEqual(await store.find(id), { id, userId: a, numberHash: "number", codeHash: "code", triesLeft: 5, createdAt: NOW, expiresAt: EXPIRES_AT, endedAt: null });
      assert.equal(await store.find(randomUUID()), null);
    });
  });

  test("takeTry: 残りを返して 5 回まで。期限の後・終わった後は取れない", async () => {
    await rolledBack(async ({ store, a }) => {
      const id = await create(store, a);
      assert.equal(await store.takeTry(id, EXPIRES_AT), null);
      const taken: (number | null)[] = [];
      for (let i = 0; i < 6; i++) taken.push(await store.takeTry(id, NOW));
      assert.deepEqual(taken, [4, 3, 2, 1, 0, null]);
      const ended = await create(store, a);
      await store.end(ended, NOW);
      assert.equal(await store.takeTry(ended, NOW), null);
      assert.equal((await store.find(ended))?.triesLeft, 5);
    });
  });

  test("use: 1 回だけ true。期限の後は false。end は終わった時刻を書き換えない", async () => {
    await rolledBack(async ({ store, a }) => {
      const id = await create(store, a);
      assert.equal(await store.use(id, EXPIRES_AT), false);
      assert.equal(await store.use(id, NOW), true);
      assert.equal(await store.use(id, NOW), false);
      await store.end(id, later(1000));
      assert.deepEqual((await store.find(id))?.endedAt, NOW);
    });
  });

  test("endOlder: その利用者の、前に作った物だけを終える", async () => {
    await rolledBack(async ({ store, a, b }) => {
      const [old, self, newer, other] = [await create(store, a, later(-1)), await create(store, a), await create(store, a, later(1)), await create(store, b, later(-1))];
      await store.endOlder({ userId: a, createdAt: NOW }, NOW);
      const ended = await Promise.all([old, self, newer, other].map(async (id) => (await store.find(id))?.endedAt ?? null));
      assert.deepEqual(ended, [NOW, null, null, null]);
    });
  });

  test("同時の takeTry は 5 本だけ、同時の use は 1 本だけ通る。利用者を消すと行も消える", async () => {
    const { eq } = await import("drizzle-orm");
    const { db } = await import("@/lib/drizzle");
    const { UserTable } = await import("@/domains/core/user/entities/drizzle");
    const { phoneCodeStore: store } = await import("./codeStore");
    const userId = await insertUser(db);
    let id = "";
    try {
      id = await create(store, userId);
      const tries = await Promise.all(Array.from({ length: 12 }, () => store.takeTry(id, NOW)));
      assert.deepEqual(tries.filter((left) => left !== null).sort(), [0, 1, 2, 3, 4]);
      const used = await Promise.all(Array.from({ length: 6 }, () => store.use(id, NOW)));
      assert.equal(used.filter(Boolean).length, 1);
    } finally {
      await db.delete(UserTable).where(eq(UserTable.id, userId));
    }
    assert.equal(await store.find(id), null);
  });
});
