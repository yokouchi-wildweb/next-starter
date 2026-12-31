// src/domains/core/auth/services/server/lockout/policy.test.ts
// 自前のパスワードのロックの決まりの検査(純粋。上流の既定の値で、失敗 1 回ごとの結果を区分ごとに見る)。
// 実行: pnpm test src/domains/core/auth/services/server/lockout/policy.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { authConfigDef } from "@/domains/core/auth/config";

import { decideAttempt, formatShortLockMessage, lockoutPolicyOf, type LockoutState } from "./policy";

const { admin, user } = authConfigDef.defaults.authLockout;
const NOW = new Date("2030-01-01T00:00:00.000Z");
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const CLEAR: LockoutState = { failedLoginCount: 0, lockedUntil: null, lastFailedLoginAt: null };

/** ロックが明けるのを待ちながら times 回失敗した時の、1 回ごとの [結果, ロックの分] */
function ladder(policy: typeof admin, times: number): Array<[string, number]> {
  let state = CLEAR;
  let now = NOW;
  const steps: Array<[string, number]> = [];
  for (let i = 0; i < times; i++) {
    const decision = decideAttempt(state, policy, now);
    assert.ok(decision.kind === "taken");
    assert.equal(decision.next.failedLoginCount, i + 1);
    const { lockedUntil } = decision.next;
    steps.push([decision.outcome, lockedUntil ? (lockedUntil.getTime() - now.getTime()) / MINUTE : 0]);
    state = decision.next;
    now = lockedUntil ?? now;
  }
  return steps;
}

const COUNTED: Array<[string, number]> = Array.from({ length: 4 }, () => ["counted", 0]);

test("管理者: 4 回まで数えるだけ、5〜14 回は毎回 30 分、15 回で永久", () => {
  assert.deepEqual(ladder(admin, 15), [
    ...COUNTED,
    ...Array.from({ length: 10 }, () => ["short_locked", 30]),
    ["permanent_locked", 30],
  ]);
});

test("一般の利用者: 5 回で 1 分、続けて 5・15・30・60 分、60 分を繰り返し、永久にはならない", () => {
  const steps = ladder(user, 40);
  assert.deepEqual(steps.slice(0, 9), [...COUNTED, ["short_locked", 1], ["short_locked", 5], ["short_locked", 15], ["short_locked", 30], ["short_locked", 60]]);
  assert.ok(steps.slice(9).every(([outcome, minutes]) => outcome === "short_locked" && minutes === 60));
});

test("永久の線: null と無しは永久にしない", () => {
  const { permanentLockThreshold: _omitted, ...absent } = admin;
  for (const policy of [{ ...admin, permanentLockThreshold: null }, absent]) {
    assert.ok(ladder(policy, 20).every(([outcome]) => outcome !== "permanent_locked"));
  }
});

test("ロック中は断るだけ。期限ちょうどで明ける", () => {
  const lockedUntil = new Date(NOW.getTime() + 1);
  const state = { failedLoginCount: 5, lockedUntil, lastFailedLoginAt: NOW };
  assert.deepEqual(decideAttempt(state, user, NOW), { kind: "locked", lockedUntil });
  assert.equal(decideAttempt(state, user, lockedUntil).kind, "taken");
});

test("時間窓: 24 時間の 1 ミリ秒前は続きから、ちょうどで 1 回目から", () => {
  for (const policy of [admin, user]) {
    const state = { failedLoginCount: 4, lockedUntil: null, lastFailedLoginAt: NOW };
    const inside = decideAttempt(state, policy, new Date(NOW.getTime() + DAY - 1));
    const edge = decideAttempt(state, policy, new Date(NOW.getTime() + DAY));
    assert.ok(inside.kind === "taken" && edge.kind === "taken");
    assert.deepEqual([inside.countBefore, inside.next.failedLoginCount, inside.outcome], [4, 5, "short_locked"]);
    assert.deepEqual([edge.countBefore, edge.next.failedLoginCount, edge.outcome], [0, 1, "counted"]);
  }
});

test("ロールの区分: 知らないロールは管理者の値", () => {
  assert.equal(lockoutPolicyOf("user").permanentLockThreshold ?? null, null);
  assert.deepEqual(lockoutPolicyOf("no-such-role"), lockoutPolicyOf("admin"));
});

test("設定の検査: 空の並びと 0 は落ち、管理者の永久の null は通る", () => {
  assert.throws(() => authConfigDef.compose({ authLockout: { user: { shortLockDurationsSeconds: [] } } }));
  assert.throws(() => authConfigDef.compose({ authLockout: { user: { shortLockThreshold: 0 } } }));
  const composed = authConfigDef.compose({ authLockout: { admin: { permanentLockThreshold: null } } });
  assert.equal(composed.authLockout.admin.permanentLockThreshold ?? null, null);
});

test("ロック中の文の時刻は、サーバーの時間帯が UTC でも日本時間", (t) => {
  const zone = process.env.TZ;
  t.after(() => (zone === undefined ? delete process.env.TZ : (process.env.TZ = zone)));
  process.env.TZ = "UTC";
  assert.equal(
    formatShortLockMessage(new Date("2030-01-01T15:05:00.000Z")),
    "アカウントが一時的にロックされています。00:05 以降に再試行してください。",
  );
});
