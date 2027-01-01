// タスク auth:firebase-password-import の画面の文の検査(Firebase・DB なし)
// 実行: pnpm test src/domains/core/auth/scripts/tasks/lib.firebase-password-import-report.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { NOT_MOVED_REASONS, type ImportCounts, type ImportOutcome, type NotMovedPeople } from "../../services/server/identity/firebasePasswordImport";
import { resultOf } from "./lib.firebase-password-import";
import { nextLines, notMovedIdLines, summaryLines } from "./lib.firebase-password-import-report";

const reasons = (over: Partial<ImportCounts["notMoved"]> = {}) =>
  ({ ...Object.fromEntries(NOT_MOVED_REASONS.map((reason) => [reason, 0])), ...over }) as ImportCounts["notMoved"];
const outcome = (over: Partial<ImportCounts> = {}, stopped: ImportOutcome["stopped"] = null): ImportOutcome => ({
  stopped,
  counts: {
    seen: 9, withoutPassword: 1, passwordAccounts: 8, moved: 3, movedFrozen: 1, refreshed: 1, unchanged: 0, broughtUnchecked: 0,
    notMoved: reasons({ emailMismatch: 1, ownPassword: 1 }), broughtKept: 1, broughtKeptBy: reasons({ withdrawn: 1 }), failed: 0, broughtGone: 0, broughtNoPassword: 0,
    ...over,
  },
});
const APPLY = "pnpm task auth:firebase-password-import -- --apply";

test("まとめ: 試し走りは「移る人」、本実行は「移した人」。0 の物は並べない", () => {
  const dry = summaryLines(outcome(), { dryRun: true }).join("\n");
  assert.match(dry, /何も書いていません/);
  assert.match(dry, /本実行で移る人: 4\(うち停止中・ロック中の人 1\)/);
  assert.doesNotMatch(dry, /移した人: /);
  const real = summaryLines(outcome(), { dryRun: false }).join("\n");
  assert.match(real, /移した人: 4/);
  assert.doesNotMatch(real, /試し走り|本実行で移る人/);
  for (const text of [dry, real]) {
    for (const row of [/\(refreshed\): 1/, /\(emailMismatch\): 1/, /\(ownPassword\): 1/, /\(withdrawn\): 1/]) assert.match(text, row);
    assert.doesNotMatch(text, /: 0|unchanged|notInDb|failed|broughtGone|途中で/);
  }
  const none = summaryLines(outcome({ moved: 0, movedFrozen: 0 }), { dryRun: true }).join("\n");
  assert.match(none, /本実行で移る人: 0$/m);
});

test("次の命令: 鍵がそろえば本実行(開発のほかは --env つき)、そろわなければ鍵の道具", () => {
  const next = (keys: Parameters<typeof nextLines>[1]["keys"], stage: "development" | "production" = "development") => nextLines(outcome(), { dryRun: true, keys, stage });
  assert.equal(next("ok").at(-1), APPLY);
  assert.equal(next("ok", "production").at(-1), `${APPLY} --env production`);
  for (const keys of ["missing", "broken", "mismatch", "unavailable"] as const) {
    assert.equal(next(keys, "production").at(-1), "pnpm ops setup firebase-password-keys --env production");
    assert.ok(!next(keys).join("\n").includes("--apply"));
  }
  assert.match(next("unavailable").join("\n"), /権限/);
  assert.deepEqual(nextLines(outcome(), { dryRun: false, keys: "ok", stage: "development" }), []);
});

test("途中で止まった・失敗が残る・和が合わない: 本実行の命令を出さない。まとめと id は途中だと言う", () => {
  for (const bad of [outcome({}, "list"), outcome({ moved: 2, failed: 1 }), outcome({ moved: 2 })]) {
    const text = nextLines(bad, { dryRun: true, keys: "ok", stage: "development" }).join("\n");
    assert.ok(!text.includes("--apply") && text.includes("もう一度"));
  }
  assert.match(summaryLines(outcome({}, "list"), { dryRun: true }).join("\n"), /途中で止まりました/);
  assert.match(summaryLines(outcome({ moved: 2, failed: 1 }), { dryRun: false }).join("\n"), /失敗\(failed\): 1/);
  assert.match(notMovedIdLines([], outcome({}, "list")).join("\n"), /全員ではありません/);
});

test("--show-ids: 理由ごとの id。前に移して残した人も出し、ownPassword は出さず、DB にいない物は件数。結果には入らない", () => {
  const people: NotMovedPeople[] = [
    { reason: "emailMismatch", brought: false, userIds: ["id-mail"] },
    { reason: "ownPassword", brought: false, userIds: ["id-own"] },
    { reason: "sharedUid", brought: false, userIds: ["id-two-a", "id-two-b"] },
    { reason: "withdrawn", brought: true, userIds: ["id-kept"] },
    { reason: "notInDb", brought: false, userIds: [] },
    { reason: "notInDb", brought: false, userIds: [] },
  ];
  const lines = notMovedIdLines(people, outcome());
  const under = (reason: string) => lines[lines.findIndex((line) => line.includes(`(${reason}`)) + 1];
  assert.equal(under("emailMismatch"), "  id-mail");
  assert.equal(under("sharedUid"), "  id-two-a");
  assert.equal(under("withdrawn"), "  id-kept");
  const text = lines.join("\n");
  assert.ok(text.includes("id-two-b") && !text.includes("id-own") && !text.includes("ownPassword"));
  assert.match(text, /\(notInDb\): 2 件/);
  assert.ok(!JSON.stringify(resultOf(outcome(), { dryRun: true, keys: "ok" })).includes("id-"));
  assert.match(notMovedIdLines([], outcome()).join("\n"), /いません/);
});
