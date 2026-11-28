// src/domains/core/userGroup/services/server/recompute/recompute.db.test.ts
// 定期計算の実 DB テスト。各試しが自分の取引の中で利用者・タグ・グループを書き、最後に戻す(開発 DB に行を残さない)。
// DATABASE_URL が無ければ skip。表・列が無ければ失敗する(先に pnpm db:push)。
// - 期限: 版が無い = すぐ、間隔の前は計算しない、グループの間隔(分)が効く
// - 続き: 1 束で止め、次の回に版の resume_after から続ける。書き終えるまで読む側は前の版
// - 切り替え: current_version・ready・computed_at・member_count。今の版と 1 つ前を残して古い版を消す
// - 失敗: 壊れた条件 = failed + 理由、今の版はそのまま。人数の上限 = failed + 理由。失敗の版は一番新しい 1 つだけ
// 試しを関心ごとに分けるのは、時間が DB の往復の数で決まるため(遠い DB では 1 往復 0.3 秒ほど)。1 本に詰めると上限の 60 秒を超える
// 実行: pnpm test --db src/domains/core/userGroup/services/server/recompute/recompute.db.test.ts

import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { config as loadEnv } from "dotenv";

const envFile = resolve(process.cwd(), process.env.ENV_FILE ?? ".env.development");
if (existsSync(envFile)) loadEnv({ path: envFile, quiet: true });

const skip = (process.env.DATABASE_URL ?? "").trim().length === 0;

class Rollback extends Error {}

const far = () => new Date(Date.now() + 60_000);
const sorted = (ids: string[]) => [...ids].sort();

type Tx = Parameters<Parameters<(typeof import("@/lib/drizzle"))["db"]["transaction"]>[0]>[0];

/**
 * 1 つの取引の中で、タグの 3 人(と削除した 1 人)・そのタグで絞る定期計算のグループを作り、試しを走らせて戻す。
 * run は DB の全部の定期計算のグループを計算するので、試しの外のグループ(開発 DB の物)を取引の中でしまい、このグループだけを計算させる
 */
async function withScheduledGroup(
  body: (ctx: Awaited<ReturnType<typeof setUp>>) => Promise<void>,
): Promise<void> {
  const { db } = await import("@/lib/drizzle");
  await assert.rejects(
    db.transaction(async (tx) => {
      await body(await setUp(tx));
      throw new Rollback();
    }),
    (error) => error instanceof Rollback,
  );
}

async function setUp(tx: Tx) {
  const { and, asc, eq, ne } = await import("drizzle-orm");
  const { UserTable, UserToUserTagTable } = await import("@/domains/core/user/entities/drizzle");
  const { UserTagTable } = await import("@/domains/core/userTag/entities/drizzle");
  const T = await import("../../../entities/drizzle");
  const { userGroupCriteria } = await import("@/domains/core/userGroup/extensions/userGroupCriteria");
  const criteria = Object.fromEntries(userGroupCriteria.map((entry) => [entry.plug.key, entry.plug]));
  const { userGroupConfigDef } = await import("../../../config");
  const { createUserGroupEvaluator } = await import("../evaluation/evaluator");
  const { createUserGroupRecompute } = await import("./recompute");

  const stamp = `ugr-test-${Date.now()}`;
  const [tag] = await tx.insert(UserTagTable).values({ name: stamp }).returning({ id: UserTagTable.id });
  /** タグ付きの利用者をまとめて 1 回で書く(往復を減らす) */
  const users = async (rows: Partial<typeof UserTable.$inferInsert>[]) => {
    const inserted = await tx
      .insert(UserTable)
      .values(rows.map((over) => ({ providerType: "local" as const, providerUid: `${stamp}-${Math.random()}`, role: "user" as const, status: "active" as const, ...over })))
      .returning({ id: UserTable.id });
    await tx.insert(UserToUserTagTable).values(inserted.map((row) => ({ userId: row.id, userTagId: tag!.id })));
    return inserted.map((row) => row.id);
  };
  const all = await users([{}, {}, {}, { deletedAt: new Date() }]);
  const tagged = all.slice(0, 3);
  const mine = { part: "hasTag", args: { tagIds: [tag!.id] } };

  const [g] = await tx.insert(T.UserGroupTable).values({ name: `${stamp}-c`, kind: "scheduled" }).returning();
  await tx.insert(T.UserGroupDefinitionTable).values({ group_id: g!.id, tree: mine as never });
  await tx
    .update(T.UserGroupTable)
    .set({ status: "archived" })
    .where(and(eq(T.UserGroupTable.kind, "scheduled"), eq(T.UserGroupTable.status, "active"), ne(T.UserGroupTable.id, g!.id)));

  const clock = { now: new Date() };
  /** batchSize 1 = 1 人ずつの束(続きの確かめ)。続きを見ない試しは既定の束で 1 回の往復に収める */
  const recompute = (over: { memberLimit?: number; batchSize?: number } = {}) =>
    createUserGroupRecompute({
      db: tx,
      criteria,
      config: userGroupConfigDef.compose({
        memberLimit: over.memberLimit ?? 100,
        recompute: { batchSize: over.batchSize ?? 1000, defaultIntervalMinutes: 60 },
      }),
      now: () => clock.now,
    });
  const e = createUserGroupEvaluator({ db: tx, criteria, config: userGroupConfigDef.compose({}), gateEnabled: () => true, now: () => clock.now });
  const versions = async () =>
    tx.select().from(T.UserGroupVersionTable).where(eq(T.UserGroupVersionTable.group_id, g!.id)).orderBy(asc(T.UserGroupVersionTable.version));
  const groupRow = async () => (await tx.select().from(T.UserGroupTable).where(eq(T.UserGroupTable.id, g!.id)))[0]!;
  const advance = (minutes: number) => {
    clock.now = new Date(clock.now.getTime() + minutes * 60_000);
  };
  return { tx, T, eq, g: g!, tagged, users, recompute, e, versions, groupRow, advance };
}

describe("定期計算(実 DB、戻す)", { skip }, () => {
  after(async () => {
    const { db } = await import("@/lib/drizzle");
    await (db as unknown as { $client?: { end: () => Promise<void> } }).$client?.end();
  });

  test("続き: 1 束で止め、続きから書き終えて切り替え、間隔の前は計算しない", async () => {
    await withScheduledGroup(async ({ g, tagged, recompute, e, versions, groupRow }) => {
      // 1 回目: 1 束で止める(版はまだ今の版でない = 読む側は 409 のまま)
      const run1 = await recompute({ batchSize: 1 }).run({ deadline: far(), maxChunks: 1 });
      assert.ok(run1.incomplete >= 1);
      let [v1] = await versions();
      assert.equal(v1!.status, "computing");
      assert.equal(v1!.member_count, 1);
      assert.ok(v1!.resume_after);
      assert.equal((await groupRow()).current_version, null);
      await assert.rejects(e.count({ groupId: g.id }));

      // 2 回目: 続きから書き終えて切り替え
      await recompute({ batchSize: 1 }).run({ deadline: far() });
      [v1] = await versions();
      assert.equal(v1!.status, "ready");
      assert.equal(v1!.member_count, 3);
      assert.ok(v1!.computedAt);
      assert.equal(v1!.resume_after, null);
      assert.equal((await groupRow()).current_version, v1!.version);
      assert.deepEqual(sorted((await e.listMemberIds(g.id)).userIds), sorted(tagged));

      // 間隔の前は計算しない
      await recompute().run({ deadline: far() });
      assert.equal((await versions()).length, 1, "間隔の前は新しい版を作らない");
    });
  });

  test("次の版: 間隔を過ぎると次の版、書きかけの間は前の版。グループの間隔で 3 つ目の版と古い版の片付け", async () => {
    await withScheduledGroup(async ({ T, eq, tx, g, users, recompute, e, versions, groupRow, advance }) => {
      await recompute().run({ deadline: far() });
      assert.equal((await groupRow()).current_version, (await versions())[0]!.version);

      // 間隔(60 分)を過ぎると次の版。書きかけの間は前の版を読む
      advance(61);
      await users([{}]); // 次の版で 4 人になる
      await recompute({ batchSize: 1 }).run({ deadline: far(), maxChunks: 1 });
      assert.equal((await versions()).length, 2);
      assert.equal((await e.count({ groupId: g.id })).count, 3, "書きかけの間は前の版");
      await recompute({ batchSize: 1 }).run({ deadline: far() });
      assert.equal((await e.count({ groupId: g.id })).count, 4);

      // グループの間隔(分)が効く: 10 分なら 11 分後に次の版。3 つ目の版で一番古い版が消える(今と 1 つ前)
      await tx.update(T.UserGroupTable).set({ recompute_interval_minutes: 10 }).where(eq(T.UserGroupTable.id, g.id));
      advance(11);
      await recompute().run({ deadline: far() });
      const kept = await versions();
      assert.deepEqual(kept.map((v) => v.status), ["ready", "ready"]);
      assert.equal((await groupRow()).current_version, kept[1]!.version);
    });
  });

  test("失敗: 人数の上限・壊れた条件は failed + 理由、今の版はそのまま、失敗の版は一番新しい 1 つだけ", async () => {
    await withScheduledGroup(async ({ T, eq, tx, g, recompute, e, versions, groupRow, advance }) => {
      await recompute().run({ deadline: far() });
      const current = (await groupRow()).current_version;
      assert.ok(current);

      // 人数の上限: failed + 理由、今の版はそのまま
      advance(61);
      await recompute({ memberLimit: 2 }).run({ deadline: far() });
      let latest = (await versions()).at(-1)!;
      assert.equal(latest.status, "failed");
      assert.match(latest.error ?? "", /上限 2/);
      assert.equal((await groupRow()).current_version, current);
      assert.equal((await e.count({ groupId: g.id })).count, 3);

      // 壊れた条件: failed + 理由、失敗の版は一番新しい 1 つだけ
      await tx.update(T.UserGroupDefinitionTable).set({ tree: { part: "nope" } as never }).where(eq(T.UserGroupDefinitionTable.group_id, g.id));
      advance(61);
      await recompute().run({ deadline: far() });
      const afterFail = await versions();
      latest = afterFail.at(-1)!;
      assert.equal(latest.status, "failed");
      assert.match(latest.error ?? "", /条件が正しくありません/);
      assert.equal(afterFail.filter((v) => v.status === "failed").length, 1);
      assert.equal((await groupRow()).current_version, current);
    });
  });
});
