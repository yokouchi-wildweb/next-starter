// src/domains/core/auth/services/server/identity/ownCredential.db.test.ts
// 自前の資格が利用者 1 人に 1 つだけの実 DB テスト。DATABASE_URL が無ければ skip。
// 同時の書き込みは別々の接続が要るので利用者を書いて試し、最後に消す(身元・許可・資格は利用者の行と一緒に消える)
// 実行: pnpm test --db src/domains/core/auth/services/server/identity/ownCredential.db.test.ts

import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { config as loadEnv } from "dotenv";

import type { DbTransaction } from "@/lib/crud/server";

const envFile = resolve(process.cwd(), process.env.ENV_FILE ?? ".env.development");
if (existsSync(envFile)) loadEnv({ path: envFile, quiet: true });

const skip = (process.env.DATABASE_URL ?? "").trim().length === 0;
const FIREBASE = "https://securetoken.google.com/own-credential-test";
const userIds: string[] = [];

async function modules() {
  const { db } = await import("@/lib/drizzle");
  const { eq, inArray } = await import("drizzle-orm");
  const { UserTable } = await import("@/domains/core/user/entities/drizzle");
  const store = await import("../connections/store");
  const { giveOwnCredential } = await import("./ownCredential");
  const { linkLoginIdentity } = await import("./linkLoginIdentity");
  return { db, eq, inArray, UserTable, store, giveOwnCredential, linkLoginIdentity };
}

/** 以前の土台の人(Firebase の身元と login の許可だけ) */
async function makeFormerUser(): Promise<string> {
  const { db, UserTable, linkLoginIdentity } = await modules();
  const userId = randomUUID();
  userIds.push(userId);
  await db.insert(UserTable).values({ id: userId, role: "user", status: "active", name: `own-${userId.slice(0, 8)}`, email: `own-${userId}@example.com` });
  await db.transaction((tx) => linkLoginIdentity({ userId, issuer: FIREBASE, subject: userId }, tx as DbTransaction));
  return userId;
}

/** 形だけ正しいハッシュ(照らさない) */
const hashOf = (n: number) => `$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHRzYWx0c2FsdA$${Buffer.from(String(n).padStart(32, "0")).toString("base64").replace(/=+$/, "")}`;

async function give(userId: string, n: number, overwrite: boolean) {
  const { db, giveOwnCredential } = await modules();
  return db.transaction((tx) => giveOwnCredential({ userId, hash: hashOf(n), overwrite }, tx as DbTransaction));
}

async function stateOf(userId: string) {
  const { store } = await modules();
  const identities = await store.listIdentitiesOfUser(userId);
  const own = identities.filter((row) => row.issuer === "local");
  return {
    own,
    firebase: identities.filter((row) => row.issuer === FIREBASE).length,
    hash: own[0] ? (await store.findPasswordCredential(own[0].id))?.hash : undefined,
    grants: (await store.listGrantsOfUser(userId)).map((row) => `${row.issuer}:${row.use}`).sort(),
  };
}

describe("自前の資格は 1 人に 1 つ(実 DB)", { skip }, () => {
  after(async () => {
    const { db, inArray, UserTable } = await modules();
    if (userIds.length > 0) await db.delete(UserTable).where(inArray(UserTable.id, userIds));
    await (db as unknown as { $client?: { end: () => Promise<void> } }).$client?.end();
  });

  test("書き換える 6 件が同時でも、身元と資格は 1 つ。皆が同じ身元を返し、前の身元と許可は残る", async () => {
    const userId = await makeFormerUser();
    const results = await Promise.all(Array.from({ length: 6 }, (_, n) => give(userId, n, true)));
    const { own, firebase, hash, grants } = await stateOf(userId);
    assert.deepEqual([own.length, firebase], [1, 1]);
    assert.ok(results.every((result) => result.written && result.identity.subject === own[0].subject));
    assert.ok(Array.from({ length: 6 }, (_, n) => hashOf(n)).includes(hash ?? ""));
    assert.deepEqual(grants, [`${FIREBASE}:login`, "local:login"]);
  });

  test("書き換えない 4 件が同時なら、書けるのは 1 件だけ。その後の書き換えは同じ身元のまま", async () => {
    const userId = await makeFormerUser();
    const results = await Promise.all(Array.from({ length: 4 }, (_, n) => give(userId, n, false)));
    const winner = results.findIndex((result) => result.written);
    assert.equal(results.filter((result) => result.written).length, 1);
    const before = await stateOf(userId);
    assert.deepEqual([before.own.length, before.hash], [1, hashOf(winner)]);

    await give(userId, 9, true);
    const now = await stateOf(userId);
    assert.deepEqual([now.own.length, now.own[0].subject, now.hash], [1, before.own[0].subject, hashOf(9)]);
  });

  test("居ない・論理削除済みの利用者は 404 で何も書かない", async () => {
    const { db, eq, UserTable } = await modules();
    const isNotFound = (error: { status?: number }) => error.status === 404;
    await assert.rejects(give(randomUUID(), 1, true), isNotFound);
    const userId = await makeFormerUser();
    await db.update(UserTable).set({ deletedAt: new Date() }).where(eq(UserTable.id, userId));
    await assert.rejects(give(userId, 1, true), isNotFound);
    assert.equal((await stateOf(userId)).own.length, 0);
  });
});
