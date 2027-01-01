// タスク auth:firebase-password-import の引数・鍵の確かめ・結果の検査(Firebase・DB なし)。鍵は作り物
// 実行: pnpm test src/domains/core/auth/scripts/tasks/lib.firebase-password-import.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { TaskNotStartedError, TaskRerunnableError } from "@/lib/task";

import { NOT_MOVED_REASONS } from "../../services/server/identity/firebasePasswordImport/decide";
import type { ImportCounts } from "../../services/server/identity/firebasePasswordImport";
import { assertKeysForApply, checkKeys, parseArgs, resultOf } from "./lib.firebase-password-import";

const KEYS = { signerKey: Buffer.alloc(64, 0xfb).toString("base64"), saltSeparator: "+w==", rounds: 8, memCost: 14 };
const ENV = { signerKey: Buffer.alloc(64, 0xfb).toString("base64url"), saltSeparator: "-w", rounds: "8", memCost: "14" };
const OTHER = { ...KEYS, signerKey: Buffer.alloc(64, 0x11).toString("base64") };
const check = (envKeys: Parameters<typeof checkKeys>[0]["envKeys"], read: () => Promise<typeof KEYS> = async () => KEYS) =>
  checkKeys({ readProjectKeys: read, envKeys });

test("引数: 旗なしと --dry-run は試し走り。知らない引数・両方は始める前に止まり、値を文に出さない", () => {
  for (const args of [[], ["--dry-run"], ["--", "--dry-run"]]) assert.deepEqual(parseArgs(args), { dryRun: true, showIds: false });
  assert.deepEqual(parseArgs(["--", "--apply"]), { dryRun: false, showIds: false });
  assert.deepEqual(parseArgs(["--show-ids"]), { dryRun: true, showIds: true });
  assert.deepEqual(parseArgs(["--apply", "--show-ids"]), { dryRun: false, showIds: true });
  assert.throws(() => parseArgs(["--show-id"]), TaskNotStartedError);
  assert.throws(() => parseArgs(["--apply", "--dry-run"]), TaskNotStartedError);
  assert.throws(() => parseArgs(["person@example.com"]), (error) => error instanceof TaskNotStartedError && !error.message.includes("person@"));
});

test("鍵: 書き方だけ違う物は同じ。空・違う物は env の名前と入れる道具を言って本実行を止め、値は出さない", async () => {
  const same = await check(ENV);
  assert.deepEqual([same.state, same.problem, same.keys], ["ok", null, KEYS]);
  assertKeysForApply(same);
  for (const [env, state, name] of [
    [{ ...ENV, signerKey: "" }, "missing", "FIREBASE_PASSWORD_HASH_SIGNER_KEY"],
    [{ ...ENV, memCost: "x" }, "broken", "FIREBASE_PASSWORD_HASH_MEM_COST"],
    [OTHER, "mismatch", "FIREBASE_PASSWORD_HASH_SIGNER_KEY"],
  ] as const) {
    const result = await check(env);
    assert.equal(result.state, state);
    assert.deepEqual(result.keys, KEYS); // 試し走りはプロジェクトの鍵で数え続ける
    assert.throws(() => assertKeysForApply(result), (error) => {
      assert.ok(error instanceof TaskNotStartedError);
      assert.ok(error.message.includes(name) && error.message.includes("firebase-password-keys"));
      for (const value of [KEYS.signerKey, ENV.signerKey, OTHER.signerKey]) assert.ok(!error.message.includes(value.slice(0, 20)));
      return true;
    });
  }
});

test("プロジェクトの鍵を読めない: 読む側の文(権限の案内・コード)をそのまま言う。env の鍵が使えればそれで数える", async () => {
  const denied = await check(ENV, async () => {
    throw new Error("権限 firebaseauth.configs.getHashConfig が要る");
  });
  assert.deepEqual([denied.state, denied.keys], ["unavailable", ENV]);
  assert.match(denied.problem ?? "", /getHashConfig/);
  assert.throws(() => assertKeysForApply(denied), TaskNotStartedError);
  const broken = await check({ ...ENV, signerKey: undefined }, async () => {
    throw new Error("読めません(TIMEOUT)");
  });
  assert.deepEqual([broken.state, broken.keys], ["unavailable", null]);
  assert.ok(broken.problem?.includes("TIMEOUT"));
});

test("結果: 失敗・途中で止まった・和が合わないのは、件数つきの打ち直せる失敗", () => {
  const reasons = () => Object.fromEntries(NOT_MOVED_REASONS.map((reason) => [reason, 0])) as ImportCounts["notMoved"];
  const counts: ImportCounts = {
    seen: 3, withoutPassword: 1, passwordAccounts: 2, moved: 2, movedFrozen: 0, refreshed: 0, unchanged: 0, broughtUnchecked: 0,
    notMoved: reasons(), broughtKept: 0, broughtKeptBy: reasons(), failed: 0, broughtGone: 0, broughtNoPassword: 0,
  };
  assert.deepEqual(resultOf({ counts, stopped: null }, { dryRun: true, keys: "ok" }), { dryRun: true, keys: "ok", ...counts });
  for (const outcome of [
    { counts, stopped: "list" as const },
    { counts, stopped: "brought" as const },
    { counts: { ...counts, moved: 1, failed: 1 }, stopped: null },
    { counts: { ...counts, moved: 1 }, stopped: null },
  ]) {
    assert.throws(() => resultOf(outcome, { dryRun: false, keys: "ok" }), (error) => error instanceof TaskRerunnableError && error.result?.seen === 3);
  }
});
