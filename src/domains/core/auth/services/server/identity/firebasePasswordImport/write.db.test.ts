// src/domains/core/auth/services/server/identity/firebasePasswordImport/write.db.test.ts
// Firebase のパスワードの持ち込みの実 DB テスト。DATABASE_URL が無ければ skip。Firebase は呼ばない(一覧は偽物、鍵・塩・ハッシュは作り物)。
// 発行元は試しだけの物なので、ほかの利用者には当たらない。自分の利用者は最後に消す(身元・許可・資格は利用者の行と一緒に消える)
// 実行: pnpm test --db src/domains/core/auth/services/server/identity/firebasePasswordImport/write.db.test.ts

import { after, before, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { config as loadEnv } from "dotenv";

import type { DbTransaction } from "@/lib/crud/server";

import type { FirebasePasswordAccount, ImportDecision } from "./decide";

const envFile = resolve(process.cwd(), process.env.ENV_FILE ?? ".env.development");
if (existsSync(envFile)) loadEnv({ path: envFile, quiet: true });
const skip = (process.env.DATABASE_URL ?? "").trim().length === 0;

const ISSUER = `https://securetoken.google.com/pw-import-${randomUUID()}`;
const KEYS = { signerKey: randomBytes(64).toString("base64"), saltSeparator: "Bw==", rounds: 8, memCost: 14 };
const userIds: string[] = [];

async function load() {
  const { db, runWithWriteFreeze } = await import("@/lib/drizzle");
  const { eq, inArray } = await import("drizzle-orm");
  const { UserTable } = await import("@/domains/core/user/entities/drizzle");
  const store = await import("../../connections/store");
  const { makeFirebaseScryptHash } = await import("@/lib/passwordHash/server");
  const { giveOwnCredential } = await import("../ownCredential");
  const { createImportWriter } = await import("./write");
  const { runPasswordImport } = await import("./run");
  const { importFirebasePasswords } = await import("./index");
  return { db, runWithWriteFreeze, eq, inArray, UserTable, store, makeFirebaseScryptHash, giveOwnCredential, createImportWriter, runPasswordImport, importFirebasePasswords };
}
let m: Awaited<ReturnType<typeof load>>;

type Status = "active" | "banned" | "withdrawn";
/** Firebase の身元だけを持つ人とそのアカウント(uid = 利用者の id) */
async function makePeople(count: number, status: Status = "active"): Promise<FirebasePasswordAccount[]> {
  const ids = Array.from({ length: count }, () => randomUUID());
  userIds.push(...ids);
  await m.db.insert(m.UserTable).values(ids.map((id) => ({ id, role: "user" as const, status, name: `pwi-${id.slice(0, 8)}`, email: `pw-import-${id}@example.com` })));
  await m.db.transaction((tx) => m.store.insertLoginIdentities(ids.map((id) => ({ userId: id, issuer: ISSUER, subject: id })), tx as DbTransaction));
  return ids.map((uid) => ({
    uid,
    email: `PW-Import-${uid}@example.com`,
    disabled: false,
    passwordHash: randomBytes(64).toString("base64url"),
    passwordSalt: randomBytes(10).toString("base64url"),
    providerData: [{ providerId: "password" }],
  }));
}
const hashOf = (account: FirebasePasswordAccount) => m.makeFirebaseScryptHash({ salt: account.passwordSalt ?? "", hash: account.passwordHash ?? "" }, KEYS);
const ARGON = `$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHRzYWx0c2FsdA$${Buffer.alloc(32, 7).toString("base64").replace(/=+$/, "")}`;

const importOf = (accounts: FirebasePasswordAccount[], dryRun = false) =>
  m.importFirebasePasswords({ issuer: ISSUER, keys: KEYS, dryRun, listPage: async () => ({ users: accounts }), logFailure: () => {} });

async function ownOf(userId: string) {
  const own = (await m.store.listIdentitiesOfUser(userId)).filter(({ issuer }) => issuer === "local");
  const credential = own[0] ? await m.store.findPasswordCredential(own[0].id) : null;
  const grants = (await m.store.listGrantsOfUser(userId)).filter(({ issuer }) => issuer === "local").map(({ use }) => use);
  return { identities: own.length, grants, credential };
}

describe("Firebase のパスワードの持ち込み(実 DB)", { skip, concurrency: 3 }, () => {
  before(async () => {
    m = await load();
  });
  after(async () => {
    if (userIds.length > 0) await m.db.delete(m.UserTable).where(m.inArray(m.UserTable.id, userIds));
    await (m.db as unknown as { $client?: { end: () => Promise<void> } }).$client?.end();
  });

  test("束で移す: 身元・許可・資格が 1 つずつ。2 回目は書かず、変わった人だけ今の値になる。ロックの列は残る", async () => {
    const [first, second, frozen] = [...(await makePeople(2)), ...(await makePeople(1, "banned"))];
    const started = await importOf([first, second, frozen]);
    assert.deepEqual([started.counts.moved, started.counts.movedFrozen, started.counts.failed], [2, 1, 0]);
    const own = await ownOf(first.uid);
    assert.deepEqual([own.identities, own.grants, own.credential?.hash, own.credential?.hash_method], [1, ["login"], hashOf(first), "firebase-scrypt"]);

    const identityId = own.credential?.identity_id ?? "";
    await m.store.writePasswordLockState(identityId, { failedLoginCount: 3, lockedUntil: null, lastFailedLoginAt: null });
    const changed = { ...first, passwordHash: randomBytes(64).toString("base64url") };
    const again = await importOf([changed, second, frozen]);
    assert.deepEqual([again.counts.moved, again.counts.refreshed, again.counts.unchanged], [0, 1, 2]);
    const now = (await ownOf(first.uid)).credential;
    assert.deepEqual([now?.hash, now?.failed_login_count], [hashOf(changed), 3]);
  });

  test("読んでから書くまでに変わった人: 自分で決めたパスワード・ログインの書き換え・退会はそのまま残り、最後の判断で数える", async () => {
    const [decided, left, rehashed] = await makePeople(3);
    await importOf([rehashed]);
    const newer = { ...rehashed, passwordHash: randomBytes(64).toString("base64url") };
    const writer = m.createImportWriter({ issuer: ISSUER, makeHash: (source) => m.makeFirebaseScryptHash(source, KEYS) });
    const { counts } = await m.runPasswordImport({
      dryRun: false,
      makeHash: (source) => m.makeFirebaseScryptHash(source, KEYS),
      listPage: async () => ({ users: [decided, left, newer] }),
      readOwners: async (uids) => {
        const read = await m.store.listAccountOwners(ISSUER, uids);
        await m.db.transaction((tx) => m.giveOwnCredential({ userId: decided.uid, hash: ARGON, overwrite: false }, tx as DbTransaction));
        await m.db.update(m.UserTable).set({ status: "withdrawn" }).where(m.eq(m.UserTable.id, left.uid));
        await m.db.transaction((tx) => m.giveOwnCredential({ userId: rehashed.uid, hash: ARGON, overwrite: true }, tx as DbTransaction));
        return read;
      },
      listBrought: async () => [],
      logFailure: () => {},
      ...writer,
    });
    assert.deepEqual([counts.moved, counts.refreshed, counts.notMoved.ownPassword, counts.notMoved.withdrawn, counts.failed], [0, 0, 2, 1, 0]);
    for (const { uid } of [decided, rehashed]) assert.equal((await ownOf(uid)).credential?.hash, ARGON);
    assert.equal((await ownOf(left.uid)).identities, 0);
  });

  test("束の中の 1 人が書けない: 束は戻り、1 人ずつでほかの人は移り、その人には何も残らない", async () => {
    const people = await makePeople(4);
    const bad = people[2];
    // 1 人だけ、表が受けない形のハッシュを渡す
    const makeHash = (source: { salt: string; hash: string }) => (source.hash === bad.passwordHash ? "unknown-form" : m.makeFirebaseScryptHash(source, KEYS));
    const steps: string[] = [];
    const { counts } = await m.runPasswordImport({
      dryRun: false,
      makeHash,
      listPage: async () => ({ users: people }),
      readOwners: (uids) => m.store.listAccountOwners(ISSUER, uids),
      listBrought: async () => [],
      logFailure: (step) => steps.push(step),
      ...m.createImportWriter({ issuer: ISSUER, makeHash }),
    });
    assert.deepEqual([counts.moved, counts.failed, steps], [3, 1, ["bundle", "write"]]);
    for (const person of people) {
      const own = await ownOf(person.uid);
      assert.deepEqual([own.identities, own.credential?.hash], person === bad ? [0, undefined] : [1, hashOf(person)]);
    }
  });

  test("厳しいメンテの中: 試し走りは凍結を開かず何も書かない。本実行は書ける", async () => {
    const people = await makePeople(1);
    const warn = mock.method(console, "warn", () => {});
    const opened = () => warn.mock.calls.filter(({ arguments: [line] }) => String(line).includes("frozen write allowed")).length;
    const dry = await m.runWithWriteFreeze({ strict: true }, () => importOf(people, true));
    assert.deepEqual([dry.counts.moved, opened(), (await ownOf(people[0].uid)).identities], [1, 0, 0]);
    const applied = await m.runWithWriteFreeze({ strict: true }, () => importOf(people));
    assert.deepEqual([applied.counts.moved, opened(), (await ownOf(people[0].uid)).identities], [1, 1, 1]);
    warn.mock.restore();
  });

  test("束 1 つ(200 人)の時間を測る", async (t) => {
    const people = await makePeople(200);
    const writer = m.createImportWriter({ issuer: ISSUER, makeHash: (source) => m.makeFirebaseScryptHash(source, KEYS) });
    const started = performance.now();
    const settled: Map<string, ImportDecision> = await writer.moveBundle(people);
    t.diagnostic(`200 人の束 1 つ: ${Math.round(performance.now() - started)} ms`);
    assert.ok([...settled.values()].every(({ kind }) => kind === "move"));
  });
});
