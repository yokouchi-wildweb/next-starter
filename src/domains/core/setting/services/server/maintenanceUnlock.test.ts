// src/domains/core/setting/services/server/maintenanceUnlock.test.ts
// 人が解く 1 つの命令(厳しい段を normal に下ろす)。偽物の依存、DB は不要
// 実行: pnpm test src/domains/core/setting/services/server/maintenanceUnlock.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { isWriteFrozen, runWithWriteFreeze } from "@/lib/drizzle";
import { DomainError } from "@/lib/errors";

import type { MaintenanceValue } from "../../utils/maintenanceWindow";
import { createMaintenanceUnlock, MAINTENANCE_UNLOCKED_ACTION, type MaintenanceUnlockAudit } from "./maintenanceUnlock";

const strict: MaintenanceValue = { enabled: true, startAt: null, endAt: null, level: "strict" };

function setup(stored: MaintenanceValue, options: { codeValue?: boolean } = {}) {
  const calls: string[] = [];
  const saved: MaintenanceValue[] = [];
  const audits: MaintenanceUnlockAudit[] = [];
  const unlock = createMaintenanceUnlock<string>({
    readMaintenance: async () => stored,
    isCodeValue: () => options.codeValue ?? false,
    transaction: async (fn) => {
      calls.push(`tx-open:frozen=${isWriteFrozen()}`);
      return fn("tx-1");
    },
    save: async (maintenance, tx) => {
      calls.push(`save:${tx}:frozen=${isWriteFrozen()}`);
      saved.push(maintenance);
    },
    audit: async (input, tx) => {
      calls.push(`audit:${tx}`);
      audits.push(input);
    },
    afterWrite: () => calls.push("memo-cleared"),
    log: () => {},
  });
  return { unlock, calls, saved, audits };
}

test("厳しい段の中で下ろす: 許しの範囲で取引を開き、段 normal・メンテを切る(期間は今のまま)、監査 1 行", async () => {
  const stored: MaintenanceValue = { ...strict, endAt: "2026-12-05T00:00:00.000Z" };
  const { unlock, calls, saved, audits } = setup(stored);
  const result = await runWithWriteFreeze({ strict: true }, () => unlock.unlockStrictMaintenance({ keepMaintenance: false }));
  const after = { enabled: false, startAt: null, endAt: "2026-12-05T00:00:00.000Z", level: "normal" };
  assert.deepEqual(result, { changed: true, before: stored, after });
  assert.deepEqual(saved, [after]);
  assert.deepEqual(calls, ["tx-open:frozen=false", "save:tx-1:frozen=false", "audit:tx-1", "memo-cleared"]);
  assert.deepEqual(audits, [
    {
      targetType: "setting",
      targetId: "global",
      action: MAINTENANCE_UNLOCKED_ACTION,
      before: { maintenance: stored },
      after: { maintenance: after },
      metadata: { keepMaintenance: false },
    },
  ]);
});

test("--keep-maintenance: メンテの有効は今のまま、段だけ normal", async () => {
  const { unlock, saved } = setup(strict);
  const result = await unlock.unlockStrictMaintenance({ keepMaintenance: true });
  assert.equal(result.changed, true);
  assert.deepEqual(saved, [{ ...strict, level: "normal" }]);
});

test("厳しい段でなければ何も書かない(changed false)", async () => {
  const normal: MaintenanceValue = { ...strict, level: "normal" };
  const { unlock, calls } = setup(normal);
  assert.deepEqual(await unlock.unlockStrictMaintenance({ keepMaintenance: false }), { changed: false, maintenance: normal });
  assert.deepEqual(calls, []);
});

test("メンテの設定がコードで持つキーなら 409 で何も書かない", async () => {
  const { unlock, calls } = setup(strict, { codeValue: true });
  await assert.rejects(unlock.unlockStrictMaintenance({ keepMaintenance: false }), (e: unknown) => e instanceof DomainError && e.status === 409);
  assert.deepEqual(calls, []);
});
