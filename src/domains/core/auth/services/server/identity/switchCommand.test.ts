// src/domains/core/auth/services/server/identity/switchCommand.test.ts
// 切り替えの命令の段の順と止まり方(偽物の依存、DB・HTTP なし): 開始の確かめで止めたら何も書かず段も上げない・
// 確かめで 1 件でもあれば仮の行を消さない・incomplete・途中の誤りでも段を戻す
// 実行: pnpm test src/domains/core/auth/services/server/identity/switchCommand.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

// 本物の束が読む物(設定・DB・生成の一覧)は空の偽物にする: 確かめるのは createSwitchCommand に偽物を渡した物だけ
mock.module("@/domains/core/auth/config", { namedExports: { authConfig: { switch: { drainSeconds: 300 } } } });
mock.module("@/domains/core/setting/services/server/settingService", { namedExports: { settingService: {} } });
mock.module("@/lib/drizzle", { namedExports: { allowFrozenWrites: (_writer: string, fn: () => unknown) => fn() } });
mock.module("@/lib/task/node", { namedExports: { taskBackup: {} } });
mock.module("./backfill", { namedExports: { runIdentityBackfill: async () => ({}), runIdentityCheck: async () => ({}), SWITCH_TABLES: [] } });
mock.module("./backfill/tables", { namedExports: { tableExists: async () => true } });
mock.module("./pendingRows", { namedExports: { deletePendingUsers: async () => ({ deleted: 0, incomplete: false }) } });

type Module = typeof import("./switchCommand");
let createSwitchCommand: Module["createSwitchCommand"];
let TaskNotStartedError: typeof import("@/lib/task").TaskNotStartedError;
before(async () => {
  ({ createSwitchCommand } = await import("./switchCommand"));
  ({ TaskNotStartedError } = await import("@/lib/task"));
});

const PREVIOUS = { enabled: false, startAt: null, endAt: null, level: "normal" };
const state = {
  calls: [] as string[],
  guard: 1 as number | null,
  writable: true,
  backupCheckFails: false,
  backfillIncomplete: false,
  checkOk: true,
  throwAt: null as string | null,
};
beforeEach(() => {
  state.calls = [];
  state.guard = 1;
  state.writable = true;
  state.backupCheckFails = false;
  state.backfillIncomplete = false;
  state.checkOk = true;
  state.throwAt = null;
});

function step(name: string): void {
  state.calls.push(name);
  if (state.throwAt === name) throw new Error(`${name} failed`);
}

function command() {
  return createSwitchCommand({
    appUrls: ["https://app.example"],
    readGuard: async (url) => ({ url, guard: state.guard, ...(state.guard === null ? { error: "guards.authSwitch が無い" } : {}) }),
    maintenanceWritable: () => state.writable,
    raiseStrict: async () => {
      step("raise");
      return { previous: PREVIOUS, visibleAfterMs: 10_000 };
    },
    restore: async (previous) => {
      assert.deepEqual(previous, PREVIOUS);
      step("restore");
    },
    drainMs: 300_000,
    sleep: async (ms) => step(`sleep:${ms}`),
    backup: {
      check: async (input) => {
        step(`backup.check:${input.tables.join(",")}`);
        if (state.backupCheckFails) throw new TaskNotStartedError("行き先がありません");
      },
      run: async () => {
        step("backup.run");
        return { method: "fake", location: "/tmp/b.dump" };
      },
    },
    args: ["--backup-to=/tmp/b.dump"],
    backupTables: async () => ["users", "auth_identities"],
    backfill: async () => {
      step("backfill");
      return { incomplete: state.backfillIncomplete, stoppedAt: state.backfillIncomplete ? "users" : null } as never;
    },
    check: async () => {
      step("check");
      return { ok: state.checkOk } as never;
    },
    deletePending: async () => {
      step("pending");
      return { deleted: 2, incomplete: false };
    },
    normalizeEmails: async () => {
      step("emails");
      return { scanned: 3, normalized: 1 };
    },
    budgetMs: 60_000,
    log: () => {},
  });
}

test("成功: 確かめ → 上げる → 待つ(上限 + 読みのメモ)→ バックアップ → 埋め戻し → 確かめ → 仮の行 → メールの正規化 → 戻す", async () => {
  const result = await command()();
  assert.equal(result.status, "succeeded");
  assert.deepEqual(state.calls, ["backup.check:users,auth_identities", "raise", "sleep:310000", "backup.run", "backfill", "check", "pending", "emails", "restore"]);
  assert.deepEqual(result.status === "succeeded" ? result.emails : null, { scanned: 3, normalized: 1 });
});

test("開始の確かめで止める(守りの無い版・低い番号・メンテを書けない・バックアップの行き先): 段を上げず何も書かない", async () => {
  for (const setup of [() => (state.guard = null), () => (state.guard = 0), () => (state.writable = false), () => (state.backupCheckFails = true)]) {
    state.calls = [];
    state.guard = 1;
    state.writable = true;
    state.backupCheckFails = false;
    setup();
    await assert.rejects(command()(), (error: unknown) => error instanceof TaskNotStartedError);
    assert.equal(state.calls.includes("raise"), false);
    assert.equal(state.calls.includes("restore"), false);
  }
});

test("確かめで 1 件でもあれば仮の行を消さず成功でない・段は戻す", async () => {
  state.checkOk = false;
  const result = await command()();
  assert.equal(result.status, "stopped");
  assert.equal(state.calls.includes("pending"), false);
  assert.equal(state.calls.includes("emails"), false);
  assert.equal(state.calls.at(-1), "restore");
});

test("埋め戻しが締切で止まれば確かめずに incomplete・段は戻す", async () => {
  state.backfillIncomplete = true;
  const result = await command()();
  assert.equal(result.status, "incomplete");
  assert.deepEqual(state.calls.slice(-2), ["backfill", "restore"]);
});

test("途中の誤り(バックアップの失敗)でも段を戻して投げる・その後の段は流さない", async () => {
  state.throwAt = "backup.run";
  await assert.rejects(command()(), /backup.run failed/);
  assert.deepEqual(state.calls.slice(-2), ["backup.run", "restore"]);
  assert.equal(state.calls.includes("backfill"), false);
});
