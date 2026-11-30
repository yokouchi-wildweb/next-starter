// src/domains/core/milestone/plugs/userLifecycle/milestones.test.ts
// 利用者の節目 hardDeleting の項目 milestones の検査(milestone の serviceと門番は偽物)
// - required で、物理削除の直前に本人の行を渡された取引で消す
// - 機能 milestone が閉じていれば走らない(enabled)
// - 生成の一覧(user の extensions/userLifecycle.ts)に載っている
// 実行: pnpm test src/domains/core/milestone/plugs/userLifecycle/milestones.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const calls: unknown[][] = [];
let open = true;
mock.module("@/featureGate", { namedExports: { gate: { enabled: (name: string) => name === "milestone" && open } } });
mock.module("@/domains/core/milestone/services/server/milestoneService", {
  namedExports: { milestoneService: { bulkDeleteByQuery: async (where: unknown, tx: unknown) => { calls.push([where, tx]); } } },
});

let item: typeof import("./milestones").item;
before(async () => {
  ({ item } = await import("./milestones"));
});

test("required で、本人の行を渡された取引で消す", async () => {
  assert.equal(item.required, true);
  const tx = { marker: "tx" };
  await item.hardDeleting?.tx?.({ userId: "u1", isDemo: false, via: "signup" }, tx as never);
  assert.deepEqual(calls, [[{ field: "user_id", op: "eq", value: "u1" }, tx]]);
});

test("機能 milestone の開閉に従う", () => {
  open = true;
  assert.equal(item.enabled?.(), true);
  open = false;
  assert.equal(item.enabled?.(), false);
});

test("生成の一覧に載っている", () => {
  const generated = readFileSync(path.join(process.cwd(), "src/domains/core/user/extensions/userLifecycle.ts"), "utf8");
  assert.match(generated, /milestone\/plugs\/userLifecycle\/milestones"/);
  assert.match(generated, /plug: userLifecycle_milestone_milestones \}/);
});
