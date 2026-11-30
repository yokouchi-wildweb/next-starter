// src/domains/core/analytics/plugs/userLifecycle/dailyActivities.test.ts
// 利用者の節目 hardDeleting の項目 dailyActivities の検査(analytics の serviceと門番は偽物)
// - required で、物理削除の直前に本人の行を渡された取引で消す
// - 機能 analytics が閉じていれば走らない(enabled)
// - 生成の一覧(user の extensions/userLifecycle.ts)に載っている
// 実行: pnpm test src/domains/core/analytics/plugs/userLifecycle/dailyActivities.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const calls: unknown[][] = [];
let open = true;
mock.module("@/featureGate", { namedExports: { gate: { enabled: (name: string) => name === "analytics" && open } } });
mock.module("@/domains/core/analytics/services/server/dauService", {
  namedExports: { deleteDailyActivitiesOfUser: async (userId: string, tx: unknown) => { calls.push([userId, tx]); } },
});

let item: typeof import("./dailyActivities").item;
before(async () => {
  ({ item } = await import("./dailyActivities"));
});

test("required で、本人の行を渡された取引で消す", async () => {
  assert.equal(item.required, true);
  const tx = { marker: "tx" };
  await item.hardDeleting?.tx?.({ userId: "u1", isDemo: false, via: "signup" }, tx as never);
  assert.deepEqual(calls, [["u1", tx]]);
});

test("機能 analytics の開閉に従う", () => {
  open = true;
  assert.equal(item.enabled?.(), true);
  open = false;
  assert.equal(item.enabled?.(), false);
});

test("生成の一覧に載っている", () => {
  const generated = readFileSync(path.join(process.cwd(), "src/domains/core/user/extensions/userLifecycle.ts"), "utf8");
  assert.match(generated, /analytics\/plugs\/userLifecycle\/dailyActivities"/);
  assert.match(generated, /plug: userLifecycle_analytics_dailyActivities \}/);
});
