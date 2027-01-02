// src/domains/core/auth/services/server/session/invalidationBoundary.test.ts
//
// 全セッション失効の境目(sessions_invalidated_at)との比較の検査(DB なし)。
// 確かめた身元を利用者に結ぶ所での境目は ../identity/bindVerifiedIdentity.test.ts
// 実行: pnpm test src/domains/core/auth/services/server/session/invalidationBoundary.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { DomainError } from "@/lib/errors";

import { assertAuthenticatedAfterInvalidation, isBeforeSessionInvalidation } from "./invalidationBoundary";

const BOUNDARY = new Date("2026-11-05T12:00:00Z");
const BOUNDARY_SECONDS = Math.floor(BOUNDARY.getTime() / 1000);

test("isBeforeSessionInvalidation: 秒に切り捨てて比べ、境目が無ければ false", () => {
  const at = new Date("2026-11-05T12:00:00.900Z");
  assert.equal(isBeforeSessionInvalidation(BOUNDARY_SECONDS - 1, at), true);
  assert.equal(isBeforeSessionInvalidation(BOUNDARY_SECONDS, at), false);
  assert.equal(isBeforeSessionInvalidation(0, null), false);
  assert.equal(isBeforeSessionInvalidation(0, undefined), false);
});

test("assertAuthenticatedAfterInvalidation: 境目より前・時刻なしは 401、同じ秒・後・境目なしは通る", () => {
  const check = (authTime: unknown, sessionsInvalidatedAt: Date | null) =>
    assertAuthenticatedAfterInvalidation({ auth_time: authTime }, { sessionsInvalidatedAt });
  const is401 = (error: unknown) => error instanceof DomainError && error.status === 401;
  assert.throws(() => check(BOUNDARY_SECONDS - 60, BOUNDARY), is401);
  assert.throws(() => check(undefined, BOUNDARY), is401);
  check(BOUNDARY_SECONDS, BOUNDARY);
  check(BOUNDARY_SECONDS + 5, BOUNDARY);
  check(undefined, null);
});
