// src/lib/drizzle の入口の見張りの実 DB テスト(開発の DB、APP_ENV development = 開発の見張りが開く、D167)。
// 試しの表 2 つ(親と ON DELETE CASCADE の子)を作って after で消す。DATABASE_URL が無ければ skip。
// - executeWrite を通った書き込みは通して名乗った登録を積む / 素の execute の書き込み(答えの印)・WITH の中の書き込み・TRUNCATE・複数の文は
//   名指しで投げて戻す / 0 行は止めない / executeWrite の名乗りの取り違えは投げる / 宣言の表の cascades の子の表は名指しせず子の印を積む /
//   取引の中は savepoint で囲むので投げた後も取引は続く / 呼び手の SAVEPOINT の文は囲まない
// 実行: pnpm test --db src/lib/drizzle/writeGuard.db.test.mts
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { after, before, describe, mock, test } from "node:test";

import { config as loadEnv } from "dotenv";

mock.module("next/cache", { namedExports: { revalidateTag: () => {} } });

const envFile = resolve(process.cwd(), process.env.ENV_FILE ?? ".env.development");
if (existsSync(envFile)) loadEnv({ path: envFile, quiet: true });

const skip = (process.env.DATABASE_URL ?? "").trim().length === 0;
const RUN = randomUUID().replace(/-/g, "").slice(0, 12);
const PARENT = `write_guard_parent_${RUN}`;
const CHILD = `write_guard_child_${RUN}`;

const recorder = () => {
  const seen: string[] = [];
  return { seen, revalidate: (tag: string) => void seen.push(tag) };
};

describe("入口の見張り(実 DB、開発の段階、試しの表は消す)", { skip }, () => {
  before(async () => {
    const { db } = await import("./index.ts");
    const { sql } = await import("drizzle-orm");
    const { provideCacheRules } = await import("@/lib/cacheTags/server");
    await db.execute(sql.raw(`create table ${PARENT} (id int primary key, title text)`));
    await db.execute(sql.raw(`create table ${CHILD} (id int primary key, parent_id int references ${PARENT}(id) on delete cascade)`));
    provideCacheRules({
      registrations: {},
      reads: {},
      invalidated: ["probeParent", "probeChild"],
      owners: {},
      tables: { [PARENT]: "probeParent", [CHILD]: "probeChild" },
      cascades: { probeParent: ["probeChild"] },
    });
  });

  after(async () => {
    const { db } = await import("./index.ts");
    const { sql } = await import("drizzle-orm");
    await db.execute(sql.raw(`drop table if exists ${CHILD}`));
    await db.execute(sql.raw(`drop table if exists ${PARENT}`));
    await (db as unknown as { $client?: { end: () => Promise<void> } }).$client?.end();
  });

  const countOf = async (table: string) => {
    const { db } = await import("./index.ts");
    const { sql } = await import("drizzle-orm");
    const rows = (await db.execute(sql.raw(`select count(*)::int as n from ${table}`))) as unknown as Array<{ n: number }>;
    return rows[0]!.n;
  };

  test("executeWrite は通して名乗った登録を積み、素の execute の書き込みは名指しで投げて戻す。0 行は止めない", async () => {
    const { db, executeWrite, UnmarkedWriteError } = await import("./index.ts");
    const { sql } = await import("drizzle-orm");
    const { runWithCacheTags } = await import("@/lib/cacheTags/server");
    const r = recorder();
    await runWithCacheTags(() => executeWrite(db, sql.raw(`insert into ${PARENT} (id, title) values (1, 'a'), (2, 'b')`), { registration: "probeParent", ids: [1, 2] }), r);
    assert.deepEqual(r.seen, ["probeParent", "probeParent:1", "probeParent:2", "probeChild", "probeChild:*"], "連鎖の子の印も積む(cascades)");

    await assert.rejects(db.execute(sql.raw(`insert into ${PARENT} (id) values (3)`)), (error) => error instanceof UnmarkedWriteError && /INSERT/.test(error.message));
    assert.equal(await countOf(PARENT), 2, "投げた書き込みは囲みが戻す");
    await db.execute(sql.raw(`update ${PARENT} set title = 'z' where id = -1`));
  });

  test("WITH の中の書き込み・TRUNCATE・複数の文は executeWrite を通っていなければ投げる。名乗りの取り違えも投げる", async () => {
    const { db, executeWrite, UnmarkedWriteError } = await import("./index.ts");
    const { sql } = await import("drizzle-orm");
    const unmarked = (error: unknown) => error instanceof UnmarkedWriteError;
    await assert.rejects(db.execute(sql.raw(`with ins as (insert into ${PARENT} (id) values (4) returning id) select count(*) from ins`)), (error) => unmarked(error) && new RegExp(PARENT).test((error as Error).message));
    await assert.rejects(db.execute(sql.raw(`truncate ${CHILD}`)), (error) => unmarked(error) && /TRUNCATE/.test((error as Error).message));
    await assert.rejects(db.execute(`select 1; select 2`), unmarked);
    await assert.rejects(executeWrite(db, sql.raw(`update ${PARENT} set title = 'c' where id = 1`), { registration: "probeChild" }), (error) => unmarked(error) && /名乗っていない表/.test((error as Error).message));
    assert.equal(await countOf(PARENT), 2);
  });

  test("外部キーの連鎖(D170): 親だけを名乗った削除が子を消しても見張りは子を名指しせず、子の印も積む", async () => {
    const { db, executeWrite } = await import("./index.ts");
    const { sql } = await import("drizzle-orm");
    const { runWithCacheTags } = await import("@/lib/cacheTags/server");
    await executeWrite(db, sql.raw(`insert into ${CHILD} (id, parent_id) values (1, 2)`), { registration: "probeChild" });
    const r = recorder();
    await runWithCacheTags(() => executeWrite(db, sql.raw(`delete from ${PARENT} where id = 2`), { registration: "probeParent", ids: [2] }), r);
    assert.equal(await countOf(CHILD), 0);
    assert.deepEqual(r.seen, ["probeParent", "probeParent:2", "probeChild", "probeChild:*"]);
  });

  test("取引の中: 投げた書き込みは savepoint だけを戻して取引は続き、呼び手の SAVEPOINT の文は囲まない", async () => {
    const { db, executeWrite, UnmarkedWriteError } = await import("./index.ts");
    const { sql } = await import("drizzle-orm");
    await db.transaction(async (tx) => {
      await assert.rejects(tx.execute(sql.raw(`delete from ${PARENT}`)), (error) => error instanceof UnmarkedWriteError);
      await tx.execute(sql.raw("savepoint probe_sp"));
      await executeWrite(tx, sql.raw(`insert into ${PARENT} (id) values (5)`), { registration: "probeParent", ids: [5] });
      await tx.execute(sql.raw("release savepoint probe_sp"));
    });
    assert.equal(await countOf(PARENT), 2, "id 1 と 5(素の delete は戻った)");
  });
});
