// src/domains/core/auth/services/server/identity/switchGate.test.ts
// 切り替えを待つ守り(偽物の依存、DB なし): 成功の記録か古い行なしで済み・済んだら読まない・待ちの間は読み直す・503 の形・DB 未設定は待たない
// 実行: pnpm test src/domains/core/auth/services/server/identity/switchGate.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, mock, test } from "node:test";
import assert from "node:assert/strict";

mock.module("@/lib/drizzle", { namedExports: { isDatabaseConfigured: () => false } });

let gate: typeof import("./switchGate");
before(async () => {
  gate = await import("./switchGate");
});

function counting(state: { record: boolean; legacy: boolean; configured?: boolean }) {
  const reads = { record: 0, legacy: 0 };
  const g = gate.createSwitchGate({
    databaseConfigured: () => state.configured ?? true,
    hasSuccessRecord: async () => {
      reads.record += 1;
      return state.record;
    },
    hasLegacyUsers: async () => {
      reads.legacy += 1;
      return state.legacy;
    },
  });
  return { g, reads };
}

test("成功の記録が無く古い行が在る間は 503 auth_switch_pending、呼ばれるたびに読み直す", async () => {
  const state = { record: false, legacy: true };
  const { g, reads } = counting(state);
  for (let i = 0; i < 2; i += 1) {
    await assert.rejects(g.assertSwitchDone(), (e: unknown) => e instanceof gate.AuthSwitchPendingError && e.status === 503 && e.code === "auth_switch_pending");
  }
  assert.equal(reads.record, 2);
  // 命令が成功した: 次の呼び出しで通り、以後は読まない
  state.record = true;
  await g.assertSwitchDone();
  await g.assertSwitchDone();
  assert.equal(reads.record, 3);
});

test("古い行の無い DB(新しいプロジェクト)は待たない・DB 未設定も待たない", async () => {
  const fresh = counting({ record: false, legacy: false });
  assert.equal(await fresh.g.isSwitchDone(), true);
  const unconfigured = counting({ record: false, legacy: true, configured: false });
  assert.equal(await unconfigured.g.isSwitchDone(), true);
  assert.equal(unconfigured.reads.record, 0);
});
