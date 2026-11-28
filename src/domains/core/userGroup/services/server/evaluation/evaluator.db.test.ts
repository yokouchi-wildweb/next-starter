// src/domains/core/userGroup/services/server/evaluation/evaluator.db.test.ts
// 評価の口の実 DB テスト。各試しが自分の取引の中で利用者・タグ・グループを書き、最後に戻す(開発 DB に行を残さない)。
// DATABASE_URL が無ければ skip。表が無ければ失敗する(先に pnpm db:push)。
// - 動的(条件の木を SQL に)・静的(一員)・定期計算(今の版の一員)の count / isMember / listMemberIds(keyset)、evaluate の試しの一覧
// - 上流の 5 つの部品のうち 4 つが実 DB で引ける(登録の時期・最後のログイン・タグ・静的グループの一員。購入金額の合計は購入の申し込みの表を読む heavy の部品で、ここでは引かない)、削除した利用者は母集団の外
// - 誤り: しまった 409・版の無い定期計算 409・heavy の動的の isMember 409・門が閉 404・時間の上限 503
// - 送信の固定: sendTarget(人数・上限・定期計算の版)と memberWhere(固定した版・述語・上限 409・門 404)
// 試しを関心ごとに分けるのは、時間が DB の往復の数で決まるため(遠い DB では 1 往復 0.3 秒ほど)。1 本に詰めると上限の 60 秒に近づく
// 実行: pnpm test --db src/domains/core/userGroup/services/server/evaluation/evaluator.db.test.ts

import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { config as loadEnv } from "dotenv";

const envFile = resolve(process.cwd(), process.env.ENV_FILE ?? ".env.development");
if (existsSync(envFile)) loadEnv({ path: envFile, quiet: true });

const skip = (process.env.DATABASE_URL ?? "").trim().length === 0;

class Rollback extends Error {}

const sorted = (ids: string[]) => [...ids].sort();

type Tx = Parameters<Parameters<(typeof import("@/lib/drizzle"))["db"]["transaction"]>[0]>[0];

/** 1 つの取引の中で利用者とタグを作り、試しを走らせて戻す */
async function withUsers(body: (ctx: Awaited<ReturnType<typeof setUp>>) => Promise<void>): Promise<void> {
  const { db } = await import("@/lib/drizzle");
  await assert.rejects(
    db.transaction(async (tx) => {
      await body(await setUp(tx));
      throw new Rollback();
    }),
    (error) => error instanceof Rollback,
  );
}

/**
 * タグの利用者 5 人(登録・最後のログインの違う 4 人と削除した 1 人)をまとめて 1 回で書く。
 * 確かめはすべてこのタグの木(mine)で絞るので、試しの外の利用者に答えが左右されない
 */
async function setUp(tx: Tx) {
  const { sql } = await import("drizzle-orm");
  const { DomainError } = await import("@/lib/errors");
  const { UserTable, UserToUserTagTable } = await import("@/domains/core/user/entities/drizzle");
  const { UserTagTable } = await import("@/domains/core/userTag/entities/drizzle");
  const T = await import("../../../entities/drizzle");
  const { userGroupCriteria } = await import("@/domains/core/userGroup/extensions/userGroupCriteria");
  const criteria = Object.fromEntries(userGroupCriteria.map((entry) => [entry.plug.key, entry.plug]));
  const { userGroupConfigDef } = await import("../../../config");
  const { createUserGroupEvaluator } = await import("./evaluator");

  const NOW = new Date();
  const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);
  const code = (error: unknown, status: number) => error instanceof DomainError && error.status === status;

  const stamp = `ug-test-${Date.now()}`;
  const [tag] = await tx.insert(UserTagTable).values({ name: stamp }).returning({ id: UserTagTable.id });
  const rows: Partial<typeof UserTable.$inferInsert>[] = [
    { createdAt: daysAgo(1), lastAuthenticatedAt: daysAgo(1) },
    { createdAt: daysAgo(400), lastAuthenticatedAt: daysAgo(200) },
    { createdAt: daysAgo(10), status: "inactive" },
    { role: "admin", createdAt: daysAgo(5), lastAuthenticatedAt: NOW },
    { deletedAt: NOW },
  ];
  const inserted = await tx
    .insert(UserTable)
    .values(rows.map((over) => ({ providerType: "local" as const, providerUid: `${stamp}-${Math.random()}`, role: "user" as const, status: "active" as const, ...over })))
    .returning({ id: UserTable.id });
  await tx.insert(UserToUserTagTable).values(inserted.map((row) => ({ userId: row.id, userTagId: tag!.id })));
  const [fresh, old, never, admin] = inserted.map((row) => row.id) as [string, string, string, string, string];
  const mine = { part: "hasTag", args: { tagIds: [tag!.id] } };

  const evaluator = (over: { gate?: boolean; criteria?: typeof criteria; timeoutMs?: number } = {}) =>
    createUserGroupEvaluator({
      db: tx,
      criteria: over.criteria ?? criteria,
      config: userGroupConfigDef.compose({ memberLimit: 3, evaluation: { timeoutMs: over.timeoutMs ?? 10_000 } }),
      gateEnabled: () => over.gate ?? true,
      now: () => NOW,
    });

  const staticGroupOf = async (members: string[]) => {
    const [group] = await tx.insert(T.UserGroupTable).values({ name: `${stamp}-s`, kind: "static" }).returning();
    await tx.insert(T.UserGroupMemberTable).values(members.map((user_id) => ({ group_id: group!.id, user_id })));
    return group!;
  };
  const dynamicGroup = async () => {
    const [group] = await tx.insert(T.UserGroupTable).values({ name: `${stamp}-d`, kind: "dynamic" }).returning();
    await tx.insert(T.UserGroupDefinitionTable).values({ group_id: group!.id, tree: mine as never });
    return group!;
  };
  const scheduledGroup = async () => {
    const [group] = await tx.insert(T.UserGroupTable).values({ name: `${stamp}-c`, kind: "scheduled" }).returning();
    return group!;
  };
  /** 定期計算の版を書いて今の版にする */
  const publishVersion = async (groupId: string, version: number, member: string) => {
    const [row] = await tx.insert(T.UserGroupVersionTable).values({ group_id: groupId, version, status: "ready" }).returning();
    await tx.insert(T.UserGroupVersionMemberTable).values({ version_id: row!.id, user_id: member });
    await tx.update(T.UserGroupTable).set({ current_version: version }).where(sql`${T.UserGroupTable.id} = ${groupId}`);
  };
  return {
    tx, T, sql, criteria, NOW, daysAgo, code, UserTable,
    fresh, old, never, admin, mine,
    evaluator, e: evaluator(), staticGroupOf, dynamicGroup, scheduledGroup, publishVersion,
  };
}

describe("ユーザーグループの評価の口(実 DB、戻す)", { skip }, () => {
  after(async () => {
    const { db } = await import("@/lib/drizzle");
    await (db as unknown as { $client?: { end: () => Promise<void> } }).$client?.end();
  });

  test("その場の評価と部品: タグの 4 人(削除した人は外)、上限 3 を超える、登録の時期・最後のログイン・not", async () => {
    await withUsers(async ({ e, mine, daysAgo, fresh, old, never, admin }) => {
      const all = await e.evaluate(mine, { sampleLimit: 2 });
      assert.equal(all.count, 4);
      assert.equal(all.overLimit, true);
      assert.equal(all.sampleUserIds.length, 2);
      assert.deepEqual(all.sampleUserIds, sorted([fresh, old, never, admin]).slice(0, 2));
      const and = (node: unknown) => ({ op: "and", children: [mine, node] });
      const count = async (node: unknown) => (await e.count({ definition: and(node) as never })).count;
      const fiveDaysAgo = { part: "signupPeriod", args: { from: daysAgo(7).toISOString(), to: daysAgo(3).toISOString() } };
      assert.equal(await count(fiveDaysAgo), 1, "5 日前に登録した 1 人(from・to の範囲)");
      assert.equal(await count({ part: "lastLoginPeriod", args: { withinDays: 365 } }), 3, "一度もログインしていない人は外");
      assert.equal(await count({ part: "signupPeriod", args: { withinDays: 30 } }), 3);
      assert.equal(await count({ part: "lastLoginPeriod", args: { notWithinDays: 90 } }), 2, "200 日前と一度も無い人");
      assert.equal(await count({ op: "not", child: fiveDaysAgo }), 3);
    });
  });

  test("保存したグループ: 静的の一員と「一員」の部品、動的の列挙は keyset、定期計算は版が無い 409 → 今の版の一員", async () => {
    await withUsers(async ({ e, mine, code, fresh, old, never, admin, staticGroupOf, dynamicGroup, scheduledGroup, publishVersion }) => {
      // 静的グループと「一員」の部品
      const staticGroup = await staticGroupOf([fresh, admin]);
      assert.equal((await e.count({ groupId: staticGroup.id })).count, 2);
      assert.equal(await e.isMember(staticGroup.id, fresh), true);
      assert.equal(await e.isMember(staticGroup.id, old), false);
      const notInStatic = { op: "and", children: [mine, { op: "not", child: { part: "inStaticGroup", args: { groupId: staticGroup.id } } }] };
      assert.equal((await e.count({ definition: notInStatic as never })).count, 2);

      // 動的グループ(保存した木)の列挙は keyset
      const dynamic = await dynamicGroup();
      const first = await e.listMemberIds(dynamic.id, { limit: 3 });
      assert.deepEqual(first.userIds, sorted([fresh, old, never, admin]).slice(0, 3));
      const second = await e.listMemberIds(dynamic.id, { limit: 3, cursor: first.nextCursor });
      assert.deepEqual(second, { userIds: sorted([fresh, old, never, admin]).slice(3), nextCursor: null });
      assert.equal(await e.isMember(dynamic.id, never), true);

      // 定期計算: 版が無い 409 → 今の版の一員
      const scheduled = await scheduledGroup();
      await assert.rejects(e.count({ groupId: scheduled.id }), (error) => code(error, 409));
      await publishVersion(scheduled.id, 1, old);
      assert.equal((await e.count({ groupId: scheduled.id })).count, 1);
      assert.equal(await e.isMember(scheduled.id, old), true);
    });
  });

  test("送信の固定(D58): sendTarget と memberWhere(固定した版・述語・上限 409・門 404)", async () => {
    await withUsers(async ({ tx, e, evaluator, code, UserTable, fresh, old, admin, staticGroupOf, dynamicGroup, scheduledGroup, publishVersion }) => {
      const idsWhere = async (where: import("drizzle-orm").SQL) =>
        sorted((await tx.select({ id: UserTable.id }).from(UserTable).where(where)).map((row) => row.id));
      const staticGroup = await staticGroupOf([fresh, admin]);
      const dynamic = await dynamicGroup();
      const scheduled = await scheduledGroup();
      await publishVersion(scheduled.id, 1, old);

      // 送り始めの確かめ(定期計算は今の版を返す)と、固定の時の述語(固定した版・1 文で users から引ける)
      assert.deepEqual(await e.sendTarget(scheduled.id), { count: 1, memberLimit: 3, overLimit: false, version: 1 });
      await publishVersion(scheduled.id, 2, fresh);
      const pinned = await e.memberWhere(scheduled.id, { version: 1 });
      assert.deepEqual(await idsWhere(pinned.where), [old], "送り始めに固定した版 1 の一員");
      assert.equal(pinned.count, 1);
      assert.equal(pinned.timeoutMs, 10_000);
      assert.deepEqual(await idsWhere((await e.memberWhere(scheduled.id)).where), [fresh], "版を渡さなければ今の版");
      await assert.rejects(e.memberWhere(scheduled.id, { version: 9 }), (error) => code(error, 409));
      assert.deepEqual(await idsWhere((await e.memberWhere(staticGroup.id)).where), sorted([fresh, admin]));
      assert.deepEqual((await e.sendTarget(dynamic.id)).overLimit, true);
      assert.equal((await e.sendTarget(dynamic.id)).version, null);
      await assert.rejects(e.memberWhere(dynamic.id), (error) => code(error, 409), "動的の 4 人は上限 3 を超える");
      await assert.rejects(evaluator({ gate: false }).memberWhere(staticGroup.id), (error) => code(error, 404));
      await assert.rejects(evaluator({ gate: false }).sendTarget(staticGroup.id), (error) => code(error, 404));
    });
  });

  test("誤り: しまった 409・heavy の動的の isMember 409・門が閉 404・その場の定義の誤り 400・時間の上限 503", async () => {
    await withUsers(async ({ tx, T, sql, e, evaluator, criteria, code, mine, fresh, admin, staticGroupOf, dynamicGroup }) => {
      const { z } = await import("zod");
      const staticGroup = await staticGroupOf([fresh, admin]);
      const dynamic = await dynamicGroup();
      await tx.update(T.UserGroupTable).set({ status: "archived" }).where(sql`${T.UserGroupTable.id} = ${staticGroup.id}`);
      await assert.rejects(e.count({ groupId: staticGroup.id }), (error) => code(error, 409));
      const heavyCriteria = { ...criteria, heavyTag: { ...criteria.hasTag!, key: "heavyTag", weight: "heavy" as const } };
      await tx.update(T.UserGroupDefinitionTable).set({ has_heavy: true }).where(sql`${T.UserGroupDefinitionTable.group_id} = ${dynamic.id}`);
      await assert.rejects(evaluator({ criteria: heavyCriteria }).isMember(dynamic.id, fresh), (error) => code(error, 409));
      await assert.rejects(evaluator({ gate: false }).count({ groupId: dynamic.id }), (error) => code(error, 404));
      await assert.rejects(e.evaluate({ part: "nope" }), (error) => code(error, 400));
      const slow = { ...criteria, slow: { key: "slow", label: "遅い", args: z.object({}).strict(), fields: [], weight: "cheap" as const, where: () => sql`pg_sleep(0.2) is not null` } };
      await assert.rejects(evaluator({ criteria: slow, timeoutMs: 50 }).evaluate({ op: "and", children: [mine, { part: "slow" }] }), (error) => code(error, 503));
    });
  });
});
