// 入口の合図(runWithEntryKicks・queueEntryKick)のテスト(DB は使わない)
// - 入口の外: 積まずに false / 入口の中: 本体の後に順に出す(本体の途中では出さない)
// - 本体が投げても出す / 合図の失敗は記録して続け、投げない
// 実行: pnpm test src/lib/drizzle/entryKick.test.mts
import assert from "node:assert/strict";
import { test } from "node:test";

import { queueEntryKick, runWithEntryKicks } from "./entryKick.ts";

test("入口の外は積まない、中は本体の後に順に出す", async () => {
  assert.equal(queueEntryKick({ label: "x", run: async () => {} }), false);
  const log: string[] = [];
  const value = await runWithEntryKicks(async () => {
    assert.equal(queueEntryKick({ label: "a", run: async () => void log.push("a") }), true);
    queueEntryKick({ label: "b", run: async () => void log.push("b") });
    assert.deepEqual(log, []);
    return 42;
  });
  assert.equal(value, 42);
  assert.deepEqual(log, ["a", "b"]);
});

test("本体が投げても出す、合図の失敗は記録して続ける", async () => {
  const log: string[] = [];
  const original = console.error;
  const errors: string[] = [];
  console.error = (line: string) => void errors.push(line);
  try {
    await assert.rejects(
      runWithEntryKicks(async () => {
        queueEntryKick({ label: "ng", run: async () => { throw new Error("kick"); } });
        queueEntryKick({ label: "ok", run: async () => void log.push("ok") });
        throw new Error("body");
      }),
      /body/,
    );
  } finally {
    console.error = original;
  }
  assert.deepEqual(log, ["ok"]);
  assert.match(errors.join("\n"), /entry kick failed.*"label":"ng"/);
});
