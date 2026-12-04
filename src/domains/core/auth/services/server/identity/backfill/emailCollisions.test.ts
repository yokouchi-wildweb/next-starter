// src/domains/core/auth/services/server/identity/backfill/emailCollisions.test.ts
// 確かめのメールの重なり(DB なし): normalizeEmail と同じ決まり(全角の空白・大文字小文字・NFC)、管理者と一般の組
// 実行: pnpm test src/domains/core/auth/services/server/identity/backfill/emailCollisions.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { createEmailCollisionCounter } from "./emailCollisions";

test("前後の空白(全角・改行も)・大文字小文字・NFC の違いだけの重なりを 1 組に数える", () => {
  const counter = createEmailCollisionCounter();
  counter.add({ id: "u1", email: "Taro@Example.com", role: "user" });
  counter.add({ id: "u2", email: "　taro@example.com\n", role: "user" });
  counter.add({ id: "u3", email: "café@example.com", role: "user" });
  counter.add({ id: "u4", email: "café@example.com", role: "user" });
  counter.add({ id: "u5", email: "jiro@example.com", role: "user" });
  assert.deepEqual(
    counter.groups().map((g) => [g.email, g.userIds, g.adminGeneral]),
    [
      ["café@example.com", ["u3", "u4"], false],
      ["taro@example.com", ["u1", "u2"], false],
    ],
  );
});

test("管理者と一般の組・メールの無い行と空白だけは数えない・Gmail の点と + は別のアドレス", () => {
  const counter = createEmailCollisionCounter();
  counter.add({ id: "a1", email: "Boss@example.com", role: "admin" });
  counter.add({ id: "u1", email: "boss@example.com", role: "user" });
  counter.add({ id: "u2", email: null, role: "user" });
  counter.add({ id: "u3", email: "  ", role: "user" });
  counter.add({ id: "u4", email: "  ", role: "user" });
  counter.add({ id: "u5", email: "b.oss+x@example.com", role: "user" });
  const groups = counter.groups();
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0], { email: "boss@example.com", userIds: ["a1", "u1"], roles: ["admin", "user"], adminGeneral: true });
});
