// src/lib/drizzle/writeGuard.ts のテスト(DB 無し: postgres-js の偽の client に drizzle を載せる)。
// - drizzle の cache の口: insert・update・delete・取引の中(入れ子の savepoint も)が onMutate で表の名前を lib/cacheTags に渡し、
//   表 → 登録で登録と登録の全部の行を積む。select と execute は呼ばない(D163)
// - 答えの印の判定 isWriteAnswer(0 行は止めない・TRUNCATE・CALL・DO・複数の文、D167)
// - 開発でない段階: 素の execute の書き込みは記録の 1 行だけ・executeWrite は印を積む(D169)
// 開発の見張り(pg_stat の前後・savepoint)は実 DB の writeGuard.db.test.mts。実行: pnpm test src/lib/drizzle
import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";

mock.module("next/cache", { namedExports: { revalidateTag: () => {} } });

const { sql } = await import("drizzle-orm");
const { integer, pgTable, text } = await import("drizzle-orm/pg-core");
const { drizzle } = await import("drizzle-orm/postgres-js");
const { setAppEnv } = await import("@/lib/appEnv");
const { provideCacheRules, runCrudWrite, runWithCacheTags } = await import("@/lib/cacheTags/server");
const { guardWrites, isWriteAnswer, runExecuteWrite, WriteMarkCache } = await import("./writeGuard.ts");

const Posts = pgTable("posts", { id: integer("id").primaryKey(), title: text("title") });
const Tags = pgTable("tags", { id: integer("id").primaryKey() });

/** 偽の postgres-js の client: 文の頭の語を答えの印にし、行は返さない */
function fakeClient(answer: (query: string) => { command: string; count: number }) {
  const queries: string[] = [];
  const client = {
    options: { parsers: {} as Record<string, unknown>, serializers: {} as Record<string, unknown> },
    unsafe(query: string) {
      queries.push(query);
      const result = Promise.resolve(Object.assign([], answer(query)));
      return Object.assign(result, { values: () => Promise.resolve([]) });
    },
    begin: (fn: (inner: unknown) => unknown) => Promise.resolve(fn(client)),
    savepoint: (fn: (inner: unknown) => unknown) => Promise.resolve(fn(client)),
  };
  return { client, queries };
}
const headCommand = (query: string) => ({ command: query.trim().split(/\s+/)[0]!.toUpperCase(), count: 1 });

const recorder = () => {
  const seen: string[] = [];
  return { seen, revalidate: (tag: string) => void seen.push(tag) };
};

let warns: string[] = [];
let restoreEnv: () => void = () => {};
beforeEach(() => {
  warns = [];
  mock.method(console, "warn", (line: string) => warns.push(line));
  restoreEnv = setAppEnv("production");
  provideCacheRules({ registrations: {}, reads: {}, invalidated: ["post", "tag"], owners: {}, tables: { posts: "post", tags: "tag" }, cascades: {} });
});
afterEach(() => {
  restoreEnv();
  mock.restoreAll();
});

test("cache の口: insert・update・delete・取引の中(入れ子も)が書いた表の登録と全部の行を積み、select と execute は積まない", async () => {
  const { client } = fakeClient(headCommand);
  const db = guardWrites(drizzle(client as never, { cache: new WriteMarkCache() }));
  const reads = recorder();
  await runWithCacheTags(async () => {
    await db.select().from(Posts);
    await db.execute(sql`select 1`);
  }, reads);
  assert.deepEqual(reads.seen, [], "読みと execute は onMutate を呼ばない");

  const insert = recorder();
  // builder は then の時に流れるので、範囲の中で await する
  await runWithCacheTags(async () => {
    await db.insert(Posts).values({ id: 1, title: "a" });
  }, insert);
  assert.deepEqual(insert.seen, ["post", "post:*"]);

  const writes = recorder();
  await runWithCacheTags(async () => {
    await db.update(Posts).set({ title: "b" });
    await db.transaction(async (tx) => {
      await tx.delete(Posts);
      await tx.transaction(async (inner) => inner.insert(Tags).values({ id: 1 }));
    });
  }, writes);
  assert.deepEqual(writes.seen, ["post", "post:*", "tag", "tag:*"]);
});

test("cache の口: crud の書き込みの間はその登録の表を積まず、別の登録の表は積む", async () => {
  const { client } = fakeClient(headCommand);
  const db = drizzle(client as never, { cache: new WriteMarkCache() });
  const r = recorder();
  await runWithCacheTags(
    () =>
      runCrudWrite("post", async () => {
        await db.insert(Posts).values({ id: 1 });
        await db.insert(Tags).values({ id: 1 });
      }),
    r,
  );
  assert.deepEqual(r.seen, ["tag", "tag:*"]);
});

test("isWriteAnswer: 行を書いた INSERT・UPDATE・DELETE・MERGE、TRUNCATE・CALL・DO・複数の文は書き込み。0 行・読み・行の鍵は書き込みでない", () => {
  const answer = (command: string, count = 1) => Object.assign([], { command, count });
  for (const command of ["INSERT", "UPDATE", "DELETE", "MERGE"]) {
    assert.equal(isWriteAnswer(answer(command)), true, command);
    assert.equal(isWriteAnswer(answer(command, 0)), false, `${command} 0 行`);
  }
  for (const command of ["TRUNCATE", "CALL", "DO"]) assert.equal(isWriteAnswer(answer(command, 0)), true, command);
  assert.equal(isWriteAnswer(answer("TRUNCATE TABLE", 0)), true, "postgres-js の答えの印は 2 語のこともある");
  assert.equal(isWriteAnswer([answer("SELECT"), answer("SELECT")]), true, "複数の文");
  for (const command of ["SELECT", "SET", "SAVEPOINT"]) assert.equal(isWriteAnswer(answer(command)), false, command);
  assert.equal(isWriteAnswer([]), false);
  assert.equal(isWriteAnswer(undefined), false);
});

test("開発でない段階: 素の execute の書き込みは止めずに記録の 1 行、書かない execute は記録しない。executeWrite は名乗った登録(と ids)を積む", async () => {
  const { client, queries } = fakeClient(headCommand);
  const db = guardWrites(drizzle(client as never, { cache: new WriteMarkCache() }));
  const r = recorder();
  await runWithCacheTags(async () => {
    await db.execute(sql`update posts set title = 'x'`);
    await db.execute(sql`select 1`);
    await runExecuteWrite(db, sql`delete from posts where id = ${1}`, { registration: "post", ids: [1] });
    await runExecuteWrite(db, sql`truncate posts, tags`, { registration: ["post", "tag"] });
  }, r);
  assert.equal(warns.length, 1);
  assert.deepEqual(JSON.parse(warns[0]!), { event: "raw write not marked", lib: "drizzle", commands: ["UPDATE"], fix: "executeWrite" });
  assert.deepEqual(r.seen, ["post", "post:1", "post:*", "tag", "tag:*"]);
  assert.equal(queries.length, 4, "開発でない段階は囲まず・統計も読まない");
  await assert.rejects(runExecuteWrite(db, sql`select 1`, { registration: "" }), /registration が空/);
});
