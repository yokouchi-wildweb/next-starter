// src/lib/drizzle の確定の後の待ち行列(withAfterCommit・queueAfterCommit・runInSavepoint)の実 DB テスト。表は書かない(select 1 だけ)。
// - 一番外の確定の後に積んだ物を順に走らせる(確定の前は走らない、1 つの失敗で止まらない)
// - 投げれば(戻れば)積んだ物を捨てる
// - savepoint の中で積んだ物: 成功で外へ移り、投げれば捨てる(外の取引は続く)
// - tx を渡す: 範囲の中なら加わる(一番外の確定を待つ)/ 範囲の外なら投げる。範囲の外で積むと投げる
// DATABASE_URL が無ければ skip。実行: pnpm test --db src/lib/drizzle/afterCommit.db.test.mts
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { after, describe, test } from "node:test";

import { config as loadEnv } from "dotenv";

const envFile = resolve(process.cwd(), process.env.ENV_FILE ?? ".env.development");
if (existsSync(envFile)) loadEnv({ path: envFile, quiet: true });

const skip = (process.env.DATABASE_URL ?? "").trim().length === 0;

describe("確定の後の待ち行列(実 DB、表は書かない)", { skip }, () => {
  after(async () => {
    const { db } = await import("./index.ts");
    await (db as unknown as { $client?: { end: () => Promise<void> } }).$client?.end();
  });

  test("確定の後に順に走らせ、失敗は記録して続ける。確定の前は走らない", async () => {
    const { withAfterCommit, queueAfterCommit } = await import("./index.ts");
    const { sql } = await import("drizzle-orm");
    const log: string[] = [];
    await withAfterCommit(undefined, async (tx) => {
      await tx.execute(sql`select 1`);
      queueAfterCommit({ label: "a", run: async () => void log.push("a") });
      queueAfterCommit({ label: "ng", run: async () => { throw new Error("ng"); } });
      queueAfterCommit({ label: "b", run: async () => void log.push("b") });
      assert.deepEqual(log, []);
    });
    assert.deepEqual(log, ["a", "b"]);
  });

  test("投げれば積んだ物を捨てる", async () => {
    const { withAfterCommit, queueAfterCommit } = await import("./index.ts");
    const log: string[] = [];
    await assert.rejects(
      withAfterCommit(undefined, async () => {
        queueAfterCommit({ label: "a", run: async () => void log.push("a") });
        throw new Error("rollback");
      }),
      /rollback/,
    );
    assert.deepEqual(log, []);
  });

  test("savepoint: 成功で外へ移り、投げれば捨てる(外の取引は続く)。tx を渡すと範囲に加わる", async () => {
    const { withAfterCommit, queueAfterCommit, runInSavepoint } = await import("./index.ts");
    const { sql } = await import("drizzle-orm");
    const log: string[] = [];
    await withAfterCommit(undefined, async (tx) => {
      await runInSavepoint(tx, async () => queueAfterCommit({ label: "ok", run: async () => void log.push("ok") }));
      await assert.rejects(
        runInSavepoint(tx, async () => {
          queueAfterCommit({ label: "dropped", run: async () => void log.push("dropped") });
          throw new Error("sp");
        }),
        /sp/,
      );
      await tx.execute(sql`select 1`);
      await withAfterCommit(tx, async () => queueAfterCommit({ label: "joined", run: async () => void log.push("joined") }));
    });
    assert.deepEqual(log, ["ok", "joined"]);
  });

  test("範囲の外: tx を渡すと投げ、積むと投げる", async () => {
    const { db, withAfterCommit, queueAfterCommit } = await import("./index.ts");
    await assert.rejects(db.transaction((tx) => withAfterCommit(tx, async () => {})), /withAfterCommit/);
    assert.throws(() => queueAfterCommit({ label: "x", run: async () => {} }), /範囲の外/);
  });
});
