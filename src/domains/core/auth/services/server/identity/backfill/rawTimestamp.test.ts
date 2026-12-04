// src/domains/core/auth/services/server/identity/backfill/rawTimestamp.test.ts
// 生の SQL の timestamp(postgres-js は文字列で返す)を Date にする(埋め戻しが drizzle の timestamp の列へ渡す前)

import assert from "node:assert/strict";
import { test } from "node:test";

import { rawTimestamp } from "./rawTimestamp";

test("文字列の timestamp(postgres-js の db.execute の形)は Date にする", () => {
  const value = rawTimestamp("2026-12-04 05:13:14.123+09");
  assert.ok(value instanceof Date);
  assert.equal(value.toISOString(), "2026-12-03T20:13:14.123Z");
});

test("Date はそのまま、null・undefined は null", () => {
  const date = new Date("2026-12-04T00:00:00Z");
  assert.equal(rawTimestamp(date), date);
  assert.equal(rawTimestamp(null), null);
  assert.equal(rawTimestamp(undefined), null);
});

test("読めない文字列は投げる(黙って null にしない)", () => {
  assert.throws(() => rawTimestamp("not a time"), /読めない/);
});
