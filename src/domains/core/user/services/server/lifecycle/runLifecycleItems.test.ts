// src/domains/core/user/services/server/lifecycle/runLifecycleItems.test.ts
//
// 節目の走らせ手の検査(DB なし。偽の tx と偽の db.transaction)。
// - 順: tx の段の required(一覧の順)→ 任意(savepoint)→ afterCommit(一番外のコミットの後)
// - required が投げる = 呼び手へ投げる(TX ごと戻る)/ 任意が投げる = その savepoint だけ戻り、続き、TX はコミット
// - afterCommit: コミットの後だけ・ロールバックなら走らない・入れ子は一番外を待つ・失敗は記録して次へ / enabled false は走らない
// - 範囲の外の tx は投げる
// 実行: pnpm test src/domains/core/user/services/server/lifecycle/runLifecycleItems.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

import type { UserLifecycleItem } from "@/domains/core/user/types";

const log: string[] = [];

/** 偽の tx: transaction(cb) は子の savepoint を作り、投げれば rollback を記録して投げ直す */
function fakeTx(name: string): { transaction: (cb: (tx: unknown) => Promise<unknown>) => Promise<unknown> } {
  return {
    async transaction(cb) {
      const child = fakeTx(`${name}>sp`);
      try {
        return await cb(child);
      } catch (error) {
        log.push(`rollback:${name}>sp`);
        throw error;
      }
    },
  };
}

mock.module("@/lib/drizzle", {
  namedExports: {
    db: {
      async transaction(cb: (tx: unknown) => Promise<unknown>) {
        try {
          const result = await cb(fakeTx("root"));
          log.push("commit");
          return result;
        } catch (error) {
          log.push("rollback:root");
          throw error;
        }
      },
    },
  },
});

let runLifecycleItems: typeof import("./runLifecycleItems").runLifecycleItems;
let withUserLifecycleTransaction: typeof import("./transaction").withUserLifecycleTransaction;
let queueAfterCommit: typeof import("./transaction").queueAfterCommit;
before(async () => {
  ({ runLifecycleItems } = await import("./runLifecycleItems"));
  ({ withUserLifecycleTransaction, queueAfterCommit } = await import("./transaction"));
});

beforeEach(() => {
  log.length = 0;
  mock.method(console, "error", (...args: unknown[]) => log.push(`error:${String(args[0])}`));
});

const event = { userId: "u1", isDemo: false, via: "admin" as const };

function item(name: string, opts: { required?: boolean; throwTx?: boolean; throwAfter?: boolean; enabled?: boolean } = {}) {
  const plug: UserLifecycleItem = {
    ...(opts.required !== undefined ? { required: opts.required } : {}),
    ...(opts.enabled !== undefined ? { enabled: () => opts.enabled as boolean } : {}),
    created: {
      tx: async () => {
        log.push(`tx:${name}`);
        if (opts.throwTx) throw new Error(`boom ${name}`);
      },
      afterCommit: async () => {
        log.push(`after:${name}`);
        if (opts.throwAfter) throw new Error(`after boom ${name}`);
      },
    },
  };
  return { domain: "d", name, plug };
}

const run = (entries: ReturnType<typeof item>[], tx?: unknown) =>
  withUserLifecycleTransaction(tx as never, (innerTx) => runLifecycleItems(entries, "created", event, innerTx, queueAfterCommit));

test("順: required(一覧の順)→ 任意 → コミット → afterCommit", async () => {
  await run([item("a", { required: false }), item("b"), item("c")]);
  assert.deepEqual(log, ["tx:b", "tx:c", "tx:a", "commit", "after:a", "after:b", "after:c"]);
});

test("required が投げると TX ごと戻り、afterCommit は走らない", async () => {
  await assert.rejects(run([item("a"), item("b", { throwTx: true }), item("c")]), /boom b/);
  assert.deepEqual(log, ["tx:a", "tx:b", "rollback:root"]);
});

test("任意が投げるとその savepoint だけ戻り、続きが走って TX はコミットする", async () => {
  await run([item("a", { required: false, throwTx: true }), item("b", { required: false }), item("c")]);
  assert.deepEqual(log, [
    "tx:c",
    "tx:a",
    "rollback:root>sp",
    "error:[userLifecycle] optional item failed: d/a.created (user u1)",
    "tx:b",
    "commit",
    "after:a",
    "after:b",
    "after:c",
  ]);
});

test("afterCommit の失敗は記録して次へ / enabled false は走らない", async () => {
  await run([item("a", { throwAfter: true }), item("off", { enabled: false }), item("b")]);
  assert.deepEqual(log, ["tx:a", "tx:b", "commit", "after:a", "error:[userLifecycle] afterCommit failed: d/a.created", "after:b"]);
});

test("呼び手の tx を渡す: afterCommit は一番外のコミットを待つ", async () => {
  await withUserLifecycleTransaction(undefined, async (outerTx) => {
    await run([item("a")], outerTx);
    log.push("outer-work");
  });
  assert.deepEqual(log, ["tx:a", "outer-work", "commit", "after:a"]);
});

test("一番外がロールバックすると積んだ afterCommit は捨てる", async () => {
  await assert.rejects(
    withUserLifecycleTransaction(undefined, async (outerTx) => {
      await run([item("a")], outerTx);
      throw new Error("outer fails");
    }),
    /outer fails/,
  );
  assert.deepEqual(log, ["tx:a", "rollback:root"]);
});

test("範囲の外の tx は投げる(黙って失わない)", async () => {
  await assert.rejects(run([item("a")], fakeTx("foreign")), /withUserLifecycleTransaction/);
  assert.deepEqual(log, []);
});

test("tx の段は印の中(required も任意も、label = <ドメイン>/<項目>.<節目>)、afterCommit は印の外", async () => {
  const { currentLifecycleTxStage } = await import("./txStage");
  const seen: string[] = [];
  const marked = (name: string, required: boolean) => ({
    domain: "d",
    name,
    plug: {
      required,
      created: {
        tx: async () => void seen.push(`tx:${currentLifecycleTxStage()}`),
        afterCommit: async () => void seen.push(`after:${currentLifecycleTxStage()}`),
      },
    } satisfies UserLifecycleItem,
  });
  await run([marked("a", true), marked("b", false)] as never);
  assert.deepEqual(seen, ["tx:d/a.created", "tx:d/b.created", "after:null", "after:null"]);
  assert.equal(currentLifecycleTxStage(), null);
});
