// src/domains/core/user/services/server/finders/grantBlockOf.test.ts
//
// 他人の行いで付く物の受け取り手の決まり(D390、DB なし): 行が無い・論理削除・退会・永久追放は付けない、一時の状態は付ける
// 実行: pnpm test src/domains/core/user/services/server/finders/grantBlockOf.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { USER_STATUSES } from "@/domains/core/user/constants";
import { grantBlockOfRow } from "./grantBlockOf";

test("付けない: 行が無い・論理削除済み(状態によらない)・退会済み・永久追放", () => {
  assert.equal(grantBlockOfRow(null), "missing");
  assert.equal(grantBlockOfRow({ status: "active", deletedAt: new Date() }), "deleted");
  assert.equal(grantBlockOfRow({ status: "withdrawn", deletedAt: null }), "withdrawn");
  assert.equal(grantBlockOfRow({ status: "banned", deletedAt: null }), "banned");
});

test("付ける: 有効・休会・処分保留・セキュリティロック・仮登録(一時の状態、得た報酬を失わせない)", () => {
  const blocked = new Set(["withdrawn", "banned"]);
  for (const status of USER_STATUSES.filter((s) => !blocked.has(s))) {
    assert.equal(grantBlockOfRow({ status, deletedAt: null }), null, status);
  }
});
