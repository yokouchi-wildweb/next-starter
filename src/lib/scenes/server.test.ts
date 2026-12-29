// src/lib/scenes/server.test.ts
// 場面の走らせ手の検査(DB なし。偽の tx = transaction で savepoint の代わりに中を呼ぶだけ、確定の後の待ち行列は lib/drizzle の範囲)。
// - 順: required の tx の段(一覧の順)→ 任意の tx の段 → 範囲が閉じた(確定の)後に afterCommit の段
// - required が投げれば投げ直す(呼び手の取引ごと戻る)。任意が投げれば記録して続け、その項目が積んだ物と afterCommit の段は捨てる
// - enabled・when で絞る。within = 外側の場面の名前の並び(入れ子は止めない)。tx の段は印の中
// - 宣言に無い段・required の無い項目は投げる
// 実行: pnpm test src/lib/scenes/server.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { queueAfterCommit, runInAfterCommitScope, type TransactionClient } from "@/lib/drizzle";

import { defineScene, type SceneEntry } from "./index";
import { currentSceneTxStage, runSceneItems } from "./server";

type Event = { amount: number };
const changed = defineScene<Event>({ name: "test.changed", stages: ["tx", "afterCommit"] });
const txOnly = defineScene<Event>({ name: "test.txOnly", stages: ["tx"] });

const fakeTx = { transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(fakeTx) } as unknown as TransactionClient;
const entry = (label: string, item: SceneEntry<Event, TransactionClient>["item"]): SceneEntry<Event, TransactionClient> => ({ label, item });

test("順: required の tx → 任意の tx → 確定の後に afterCommit。任意の失敗はそこだけ(積んだ物と afterCommit を捨てる)", async () => {
  const log: string[] = [];
  await runInAfterCommitScope(async () => {
    await runSceneItems(
      changed,
      [
        entry("opt-ok", { required: false, tx: async () => void log.push("opt-ok.tx"), afterCommit: async () => void log.push("opt-ok.after") }),
        entry("req", { required: true, tx: async () => void log.push("req.tx"), afterCommit: async () => void log.push("req.after") }),
        entry("opt-ng", {
          required: false,
          tx: async () => {
            queueAfterCommit({ label: "inner", run: async () => void log.push("opt-ng.queued") });
            throw new Error("boom");
          },
          afterCommit: async () => void log.push("opt-ng.after"),
        }),
      ],
      { amount: 1 },
      fakeTx,
    );
    assert.deepEqual(log, ["req.tx", "opt-ok.tx"], "確定の前は tx の段だけ");
  });
  assert.deepEqual(log, ["req.tx", "opt-ok.tx", "opt-ok.after", "req.after"]);
});

test("required が投げれば投げ直す", async () => {
  await assert.rejects(
    runInAfterCommitScope(() =>
      runSceneItems(changed, [entry("req", { required: true, tx: async () => { throw new Error("stop"); } })], { amount: 1 }, fakeTx),
    ),
    /stop/,
  );
});

test("enabled・when で絞り、when は出来事と within を受ける", async () => {
  const log: string[] = [];
  await runInAfterCommitScope(() =>
    runSceneItems(
      txOnly,
      [
        entry("off", { required: false, enabled: () => false, tx: async () => void log.push("off") }),
        entry("small", { required: false, when: (event) => event.amount < 10, tx: async () => void log.push("small") }),
        entry("big", { required: false, when: (event, meta) => event.amount >= 10 && meta.within.length === 0, tx: async () => void log.push("big") }),
      ],
      { amount: 20 },
      fakeTx,
    ),
  );
  assert.deepEqual(log, ["big"]);
});

test("入れ子: 場面の中から起きた場面の項目は within に外側の名前を受ける。tx の段は印の中", async () => {
  const seen: unknown[] = [];
  await runInAfterCommitScope(() =>
    runSceneItems(
      changed,
      [
        entry("outer", {
          required: true,
          tx: async (_event, tx) => {
            seen.push(currentSceneTxStage());
            await runSceneItems(
              txOnly,
              [entry("inner", { required: true, tx: async (_e, _tx, meta) => void seen.push(meta.within) })],
              { amount: 2 },
              tx,
            );
          },
        }),
      ],
      { amount: 1 },
      fakeTx,
    ),
  );
  assert.deepEqual(seen, ["test.changed:outer", ["test.changed"]]);
  assert.equal(currentSceneTxStage(), null);
});

test("宣言に無い段・required の無い項目は投げる(プログラムの誤り)", async () => {
  await assert.rejects(
    runSceneItems(txOnly, [entry("late", { required: false, afterCommit: async () => {} })], { amount: 1 }, fakeTx),
    /宣言に無い段 afterCommit/,
  );
  await assert.rejects(
    runSceneItems(txOnly, [entry("noreq", { tx: async () => {} } as never)], { amount: 1 }, fakeTx),
    /required/,
  );
});
