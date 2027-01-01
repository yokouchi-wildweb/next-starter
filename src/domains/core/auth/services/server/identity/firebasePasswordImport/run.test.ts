// src/domains/core/auth/services/server/identity/firebasePasswordImport/run.test.ts
// 持ち込みの流れと件数の検査(DB・Firebase なし。一覧・読み・書きは偽物の表)
// 実行: pnpm test src/domains/core/auth/services/server/identity/firebasePasswordImport/run.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import type { AccountOwnerRow } from "../../connections/store";
import { decideAll, type FirebasePasswordAccount, type ImportDecision } from "./decide";
import { BUNDLE_SIZE, countsAddUp, runPasswordImport, type ImportCounts, type ImportStep, type NotMovedPeople } from "./run";

const PAGE = 1000;
const makeHash = ({ salt, hash }: { salt: string; hash: string }) => `${salt}.${hash}`;

const account = (uid: string, over: Partial<FirebasePasswordAccount> = {}): FirebasePasswordAccount => ({
  uid,
  email: `${uid}@example.com`,
  disabled: false,
  passwordHash: `H-${uid}`,
  passwordSalt: "S",
  providerData: [{ providerId: "password" }],
  ...over,
});
const owner = (uid: string, over: Partial<AccountOwnerRow> = {}): AccountOwnerRow => ({
  subject: uid,
  userId: `user-${uid}`,
  role: "user",
  status: "active",
  email: `${uid}@example.com`,
  deletedAt: null,
  own: null,
  ...over,
});
const brought = (uid: string, hash = `S.H-${uid}`): AccountOwnerRow["own"] => ({ identityId: `idn-${uid}`, hash, method: "firebase-scrypt" });

/** 偽物の表の上で回す。書きは本物と同じく、読み直して判断してから */
function world(accounts: FirebasePasswordAccount[], owners: AccountOwnerRow[], options: { dryRun?: boolean; pageSize?: number } = {}) {
  const table = new Map(owners.map((row) => [row.subject, row]));
  const calls = { list: 0, owners: 0, bundle: 0, one: 0, brought: 0 };
  const failures: ImportStep[] = [];
  const notMoved: NotMovedPeople[] = [];
  /** この uid を書くと投げる */
  const broken = new Set<string>();
  const hooks = { listFailsAt: 0, ownersFailAt: 0, beforeWrite: () => {} };
  const size = options.pageSize ?? PAGE;
  let writes = 0;

  const settle = (target: readonly FirebasePasswordAccount[], single: boolean): Map<string, ImportDecision> => {
    hooks.beforeWrite();
    const rows = target.flatMap(({ uid }) => table.get(uid) ?? []);
    const decisions = decideAll(target, rows, makeHash);
    if (target.some(({ uid }) => broken.has(uid) && decisions.get(uid)?.kind === "move")) throw new Error("write failed");
    for (const [uid, decision] of decisions) {
      const row = table.get(uid);
      if (!row || (decision.kind !== "move" && !(single && decision.kind === "refresh"))) continue;
      row.own = brought(uid, decision.hash);
      writes += 1;
    }
    return decisions;
  };
  const run = () =>
    runPasswordImport({
      dryRun: options.dryRun ?? false,
      makeHash,
      listPage: async (token) => {
        calls.list += 1;
        const start = Number(token ?? 0);
        if (hooks.listFailsAt === calls.list) throw new Error("list failed");
        return { users: accounts.slice(start, start + size), pageToken: start + size < accounts.length ? String(start + size) : undefined };
      },
      readOwners: async (uids) => {
        calls.owners += 1;
        if (hooks.ownersFailAt === calls.owners) throw new Error("read failed");
        return uids.flatMap((uid) => (table.has(uid) ? [structuredClone(table.get(uid) as AccountOwnerRow)] : []));
      },
      moveBundle: async (bundle) => {
        calls.bundle += 1;
        return settle(bundle, false);
      },
      writeOne: async (one) => {
        calls.one += 1;
        return settle([one], true).get(one.uid) as ImportDecision;
      },
      listBrought: async ({ after, limit }) => {
        calls.brought += 1;
        return [...table.values()]
          .filter((row) => row.own?.method === "firebase-scrypt")
          .map((row) => ({ identityId: row.own?.identityId ?? "", subjects: [row.subject] }))
          .sort((a, b) => (a.identityId < b.identityId ? -1 : 1))
          .filter(({ identityId }) => !after || identityId > after)
          .slice(0, limit);
      },
      logFailure: (step) => failures.push(step),
      onNotMoved: (people) => notMoved.push(people),
    });
  return { run, table, calls, failures, notMoved, broken, hooks, writes: () => writes };
}

/** 0 でない件数だけ */
const short = (counts: ImportCounts) =>
  Object.fromEntries(
    Object.entries({ ...counts, notMoved: undefined, broughtKeptBy: undefined, ...counts.notMoved }).filter(([, value]) => value),
  );

test("件数: 移す・凍結中・替える・そのまま・移さない・持ち込み済みで今は移さない型。和が合い、2 回目は 0 件書く", async () => {
  const accounts = [
    account("a"),
    account("frozen"),
    account("changed"),
    account("same"),
    account("gone-from-db"),
    account("own"),
    account("left", { email: "other@example.com" }),
    account("custom", { passwordHash: undefined, providerData: [] }),
    account("dropped", { passwordHash: undefined, providerData: [{ providerId: "phone" }] }),
  ];
  const w = world(accounts, [
    owner("a"),
    owner("frozen", { status: "banned" }),
    owner("changed", { own: brought("changed", "S.old") }),
    owner("same", { own: brought("same") }),
    owner("own", { own: { identityId: "idn-own", hash: "mine", method: "argon2id" } }),
    owner("left", { own: brought("left") }),
    owner("dropped", { own: brought("dropped") }),
    owner("vanished", { own: brought("vanished") }),
  ], { pageSize: 4 });
  const first = await w.run();
  assert.equal(first.stopped, null);
  assert.ok(countsAddUp(first.counts));
  const common = { seen: 9, withoutPassword: 2, passwordAccounts: 7, notInDb: 1, ownPassword: 1, broughtKept: 1, broughtGone: 1, broughtNoPassword: 1 };
  assert.deepEqual(short(first.counts), { ...common, moved: 1, movedFrozen: 1, refreshed: 1, unchanged: 1 });
  assert.equal(first.counts.broughtKeptBy.emailMismatch, 1);
  assert.equal(w.table.get("own")?.own?.hash, "mine");
  assert.equal(w.writes(), 3);
  // だれを移さなかったかは onNotMoved だけに渡り、結果には入らない
  assert.deepEqual(w.notMoved, [
    { reason: "notInDb", brought: false, userIds: [] },
    { reason: "ownPassword", brought: false, userIds: ["user-own"] },
    { reason: "emailMismatch", brought: true, userIds: ["user-left"] },
  ]);
  assert.ok(!JSON.stringify(first).includes("user-"));

  const second = await w.run();
  assert.deepEqual(short(second.counts), { ...common, unchanged: 4 });
  assert.equal(w.writes(), 3);
});

test("試し走りは書かず、同じ件数を出す", async () => {
  const w = world([account("a"), account("b")], [owner("a"), owner("b", { own: brought("b", "S.old") })], { dryRun: true });
  const { counts } = await w.run();
  assert.deepEqual(short(counts), { seen: 2, passwordAccounts: 2, moved: 1, refreshed: 1 });
  assert.deepEqual([w.writes(), w.calls.bundle, w.calls.one], [0, 0, 0]);
});

test("束の中の 1 人の失敗: 束を 1 人ずつやり直し、その人だけ失敗に数える", async () => {
  const uids = Array.from({ length: 30 }, (_, n) => `u${n}`);
  const w = world(uids.map((uid) => account(uid)), uids.map((uid) => owner(uid)));
  w.broken.add("u7");
  const { counts } = await w.run();
  assert.ok(countsAddUp(counts));
  assert.deepEqual(short(counts), { seen: 30, passwordAccounts: 30, moved: 29, failed: 1 });
  assert.deepEqual(w.failures, ["bundle", "write"]);
  assert.deepEqual([w.calls.bundle, w.calls.one], [1, 30]);
});

test("一覧が途中で止まる: そこまでは済み、打ち直すと続きから進む", async () => {
  const uids = ["a", "b", "c", "d"];
  const w = world(uids.map((uid) => account(uid)), uids.map((uid) => owner(uid)), { pageSize: 2 });
  w.hooks.listFailsAt = 2;
  const first = await w.run();
  assert.equal(first.stopped, "list");
  assert.deepEqual([first.counts.moved, w.writes()], [2, 2]);
  const second = await w.run();
  assert.equal(second.stopped, null);
  assert.deepEqual(short(second.counts), { seen: 4, passwordAccounts: 4, moved: 2, unchanged: 2 });
});

test("持ち主の束が読めない: そのページの全員を失敗に数え、次のページへ進む", async () => {
  const uids = ["a", "b", "c"];
  const w = world(uids.map((uid) => account(uid)), uids.map((uid) => owner(uid)), { pageSize: 2 });
  w.hooks.ownersFailAt = 1;
  const { counts } = await w.run();
  assert.ok(countsAddUp(counts));
  assert.deepEqual(short(counts), { seen: 3, passwordAccounts: 3, moved: 1, failed: 2 });
});

test("読んだ後に変わった人は、書く所の判断で数える", async () => {
  const w = world([account("a"), account("b"), account("c")], [owner("a"), owner("b"), owner("c")]);
  w.hooks.beforeWrite = () => {
    Object.assign(w.table.get("a") as AccountOwnerRow, { status: "withdrawn" });
    if (w.calls.one === 0) (w.table.get("b") as AccountOwnerRow).own = brought("b", "S.by-another-run");
  };
  const { counts } = await w.run();
  assert.ok(countsAddUp(counts));
  assert.deepEqual(short(counts), { seen: 3, passwordAccounts: 3, moved: 1, refreshed: 1, withdrawn: 1 });
  assert.deepEqual(w.notMoved, [{ reason: "withdrawn", brought: false, userIds: ["user-a"] }]);
});

test("12,000 人の呼び出しの数: 一覧 12・持ち主の読み 12・束 60。2 回目は書かない", async () => {
  const uids = Array.from({ length: 12_000 }, (_, n) => `u${String(n).padStart(5, "0")}`);
  const w = world(uids.map((uid) => account(uid)), uids.map((uid) => owner(uid)));
  assert.equal((await w.run()).counts.moved, 12_000);
  assert.deepEqual(w.calls, { list: 12, owners: 12, bundle: 12_000 / BUNDLE_SIZE, one: 0, brought: 13 });
  const { counts } = await w.run();
  assert.deepEqual(short(counts), { seen: 12_000, passwordAccounts: 12_000, unchanged: 12_000 });
  assert.deepEqual(w.calls, { list: 24, owners: 24, bundle: 60, one: 0, brought: 26 });
});
