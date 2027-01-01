// src/lib/drizzle/writeFreeze.ts と見張りの凍結(writeGuard.ts)のテスト(DB 無し: postgres-js の偽の client に drizzle を載せる)。
// - 範囲の外・strict false: 今どおり(余分な取引も文も無い)
// - 凍結中: 組み立て型の insert・update・delete(取引の中・with も)と executeWrite は SQL を送る前に WriteFrozenError。読みは通る
// - 凍結中の素の execute と取引は読み取り専用の取引で流れ、書けば 25006 → WriteFrozenError
// - allowFrozenWrites の中は書ける(記録 1 行)・runLossyWrite は凍結中だけ飛ばして記録 1 行
// 実行: pnpm test src/lib/drizzle
import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";

mock.module("next/cache", { namedExports: { revalidateTag: () => {} } });

const { sql } = await import("drizzle-orm");
const { integer, pgTable, text } = await import("drizzle-orm/pg-core");
const { drizzle } = await import("drizzle-orm/postgres-js");
const { setAppEnv } = await import("@/lib/appEnv");
const { provideCacheRules } = await import("@/lib/cacheTags/server");
const { guardWrites, runExecuteWrite, WriteMarkCache } = await import("./writeGuard.ts");
const { allowFrozenWrites, isFreezeStrict, isWriteFrozen, runLossyWrite, runWithWriteFreeze, WriteFrozenError } = await import("./writeFreeze.ts");

const Posts = pgTable("posts", { id: integer("id").primaryKey(), title: text("title") });

const WRITE_HEADS = new Set(["INSERT", "UPDATE", "DELETE", "TRUNCATE"]);

/** 偽の postgres-js の client: 送った文を積む。set transaction read only の後の取引で書く文は 25006 で断る(PostgreSQL の代わり) */
function fakeClient() {
  const queries: string[] = [];
  let readOnly = false;
  const client = {
    options: { parsers: {} as Record<string, unknown>, serializers: {} as Record<string, unknown> },
    unsafe(query: string) {
      queries.push(query);
      const head = query.trim().split(/\s+/)[0]!.toUpperCase();
      if (/^set transaction .*read only/i.test(query)) readOnly = true;
      const result =
        readOnly && WRITE_HEADS.has(head)
          ? Promise.reject(Object.assign(new Error("cannot execute in a read-only transaction"), { code: "25006" }))
          : Promise.resolve(Object.assign([], { command: head, count: 1 }));
      return Object.assign(result, { values: () => result.then(() => []) });
    },
    begin: async (fn: (inner: unknown) => unknown) => {
      try {
        return await fn(client);
      } finally {
        readOnly = false;
      }
    },
    savepoint: (fn: (inner: unknown) => unknown) => Promise.resolve(fn(client)),
  };
  return { client, queries };
}

const makeDb = () => {
  const { client, queries } = fakeClient();
  return { db: guardWrites(drizzle(client as never, { cache: new WriteMarkCache() })), queries };
};

let warns: string[] = [];
let restoreEnv: () => void = () => {};
beforeEach(() => {
  warns = [];
  mock.method(console, "warn", (line: string) => warns.push(line));
  restoreEnv = setAppEnv("production");
  provideCacheRules({ registrations: {}, reads: {}, invalidated: ["post"], owners: {}, tables: { posts: "post" }, cascades: {} });
});
afterEach(() => {
  restoreEnv();
  mock.restoreAll();
});

test("範囲の外と strict false: 今どおり書け、余分な取引も文も無い", async () => {
  for (const wrap of [<T,>(fn: () => T) => fn(), <T,>(fn: () => T) => runWithWriteFreeze({ strict: false }, fn)]) {
    const { db, queries } = makeDb();
    await wrap(async () => {
      assert.equal(isWriteFrozen(), false);
      await db.insert(Posts).values({ id: 1 });
      await db.execute(sql`select 1`);
      await db.transaction(async (tx) => tx.update(Posts).set({ title: "a" }));
      await runExecuteWrite(db, sql`delete from posts`, { registration: "post" });
    });
    assert.equal(queries.length, 4);
    assert.ok(!queries.some((query) => /set transaction/i.test(query)));
  }
});

test("凍結中: 組み立て型の書き込み(取引の中・入れ子・with も)と executeWrite は SQL を送る前に断り、読みは通る", async () => {
  const { db, queries } = makeDb();
  await runWithWriteFreeze({ strict: true }, async () => {
    assert.equal(isWriteFrozen(), true);
    await db.select().from(Posts);
    const sent = queries.length;
    await assert.rejects(async () => db.insert(Posts).values({ id: 1 }), (error: unknown) => error instanceof WriteFrozenError && error.operation === "insert");
    await assert.rejects(async () => db.update(Posts).set({ title: "a" }), WriteFrozenError);
    await assert.rejects(async () => db.delete(Posts), WriteFrozenError);
    const cte = db.$with("sq").as(db.select().from(Posts));
    await assert.rejects(async () => db.with(cte).delete(Posts), WriteFrozenError);
    await assert.rejects(
      runExecuteWrite(db, sql`delete from posts`, { registration: "post" }),
      (error: unknown) => error instanceof WriteFrozenError && error.operation === "executeWrite" && error.code === "write_frozen",
    );
    await assert.rejects(
      db.transaction(async (tx) => {
        await tx.select().from(Posts);
        await tx.transaction(async (inner) => inner.insert(Posts).values({ id: 2 }));
      }),
      WriteFrozenError,
    );
    assert.ok(!queries.slice(sent).some((query) => /^\s*(insert|update|delete)/i.test(query)), "書き込みの文は送っていない");
  });
});

test("凍結中: 素の execute と取引は読み取り専用の取引で流れ、書けば 25006 → WriteFrozenError", async () => {
  const { db, queries } = makeDb();
  await runWithWriteFreeze({ strict: true }, async () => {
    await db.execute(sql`select 1`);
    assert.ok(queries.some((query) => /^set transaction read only/i.test(query)), "素の execute は読み取り専用の取引");
    await assert.rejects(
      db.execute(sql`update posts set title = 'x'`),
      (error: unknown) => error instanceof WriteFrozenError && error.operation === "execute" && (error.cause as { code?: string }).code === "25006",
    );
    await assert.rejects(db.transaction(async (tx) => tx.execute(sql`delete from posts`)), WriteFrozenError);
  });
});

test("allowFrozenWrites: 凍結中も書け(記録 1 行)、凍結していなければ記録しない", async () => {
  const { db, queries } = makeDb();
  await runWithWriteFreeze({ strict: true }, () =>
    allowFrozenWrites("manual-unlock", async () => {
      assert.equal(isWriteFrozen(), false);
      await db.insert(Posts).values({ id: 1 });
      await db.transaction(async (tx) => tx.execute(sql`update posts set title = 'x'`));
    }),
  );
  assert.ok(!queries.some((query) => /set transaction/i.test(query)));
  assert.deepEqual(warns.map((line) => JSON.parse(line)).filter((line) => line.event === "frozen write allowed"), [
    { event: "frozen write allowed", lib: "drizzle", writer: "manual-unlock" },
  ]);
  warns = [];
  await allowFrozenWrites("always-route", async () => db.insert(Posts).values({ id: 2 }));
  // 凍結していなければ許しの記録は無い(書き込みの印 lib/cacheTags の「リクエストの外」の記録は別の物)
  assert.deepEqual(warns.map((line) => JSON.parse(line)).filter((line) => line.event === "frozen write allowed"), []);
});

test("allowFrozenWrites: 取引ごとに何度開いても記録は範囲と書き手ごとに 1 行。許しの外はまた断る", async () => {
  const { db } = makeDb();
  const allowed = () => warns.map((line) => JSON.parse(line)).filter((line) => line.event === "frozen write allowed");
  const before = allowed().length;
  const run = () =>
    runWithWriteFreeze({ strict: true }, async () => {
      for (const id of [1, 2, 3]) {
        await allowFrozenWrites("firebase-password-import", () => db.transaction(async (tx) => tx.insert(Posts).values({ id })));
      }
      assert.equal(isWriteFrozen(), true);
      assert.throws(() => db.insert(Posts), WriteFrozenError);
    });
  await run();
  assert.deepEqual(allowed().slice(before), [{ event: "frozen write allowed", lib: "drizzle", writer: "firebase-password-import" }]);
  await run();
  assert.equal(allowed().length - before, 2);
});

test("runLossyWrite: 凍結中は呼ばずに undefined と記録 1 行、ほかは答えを返す", async () => {
  let calls = 0;
  const write = async () => ++calls;
  assert.equal(await runLossyWrite("device.lastSeen", write), 1);
  assert.equal(await runWithWriteFreeze({ strict: true }, () => runLossyWrite("device.lastSeen", write)), undefined);
  assert.equal(calls, 1);
  assert.deepEqual(JSON.parse(warns.at(-1)!), { event: "lossy write skipped", lib: "drizzle", label: "device.lastSeen" });
  assert.equal(await runWithWriteFreeze({ strict: true }, () => allowFrozenWrites("manual-unlock", () => runLossyWrite("x", write))), 2);
});

test("isFreezeStrict: 厳しい段の範囲の中は許す書き手の中でも true、範囲の外と strict false は false", () => {
  assert.equal(isFreezeStrict(), false);
  assert.equal(runWithWriteFreeze({ strict: false }, () => isFreezeStrict()), false);
  assert.equal(runWithWriteFreeze({ strict: true }, () => isFreezeStrict()), true);
  assert.equal(runWithWriteFreeze({ strict: true }, () => allowFrozenWrites("always-route", () => isFreezeStrict())), true);
});
