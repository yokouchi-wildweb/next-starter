// src/domains/core/auth/services/server/identity/pendingBlockers.test.ts
// 仮の行を消させない外部キーの守り(偽物のカタログ、DB なし): RESTRICT / NO ACTION の行は一覧(上限つき + 数)・
// CASCADE / SET NULL / SET DEFAULT は数えず探しもしない・利用者は外部キーをまたいで重ねない・直し方の文
// 実行: pnpm test src/domains/core/auth/services/server/identity/pendingBlockers.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, mock, test } from "node:test";
import assert from "node:assert/strict";

mock.module("@/lib/drizzle", { namedExports: { db: {} } });

type Module = typeof import("./pendingBlockers");
let findPendingBlockers: Module["findPendingBlockers"];
let describePendingBlockers: Module["describePendingBlockers"];
before(async () => {
  ({ findPendingBlockers, describePendingBlockers } = await import("./pendingBlockers"));
});

type Fk = { schema: string; table: string; column: string; confdeltype: string };
const FKS: Fk[] = [
  { schema: "public", table: "user_items", column: "user_id", confdeltype: "r" },
  { schema: "shop", table: "orders", column: "buyer_id", confdeltype: "a" },
  { schema: "public", table: "auth_identities", column: "user_id", confdeltype: "c" },
  { schema: "public", table: "message_deliveries", column: "user_id", confdeltype: "n" },
  { schema: "public", table: "notes", column: "owner_id", confdeltype: "d" },
];

function fakes(hits: Record<string, string[]>) {
  const asked: string[] = [];
  return {
    asked,
    deps: {
      listUserForeignKeys: async () => FKS,
      findPendingHits: async (fk: Fk, limit: number) => {
        asked.push(`${fk.table}.${fk.column}`);
        const all = hits[`${fk.table}.${fk.column}`] ?? [];
        return { userIds: all.slice(0, limit), total: all.length, allIds: all };
      },
    },
  };
}

test("RESTRICT / NO ACTION の行は一覧(上限つき + 数)・CASCADE / SET NULL / SET DEFAULT は探さない・利用者は重ねない", async () => {
  const { asked, deps } = fakes({ "user_items.user_id": ["u1", "u2", "u3"], "orders.buyer_id": ["u2"] });
  const report = await findPendingBlockers(deps, 2);
  assert.deepEqual(asked, ["user_items.user_id", "orders.buyer_id"]);
  assert.deepEqual(report, {
    blockers: [
      { table: "public.user_items", column: "user_id", onDelete: "restrict", userIds: ["u1", "u2"], total: 3 },
      { table: "shop.orders", column: "buyer_id", onDelete: "no action", userIds: ["u2"], total: 1 },
    ],
    blockedUsers: 3,
  });
  const text = describePendingBlockers(report);
  assert.match(text, /public\.user_items\.user_id\(ON DELETE RESTRICT\): 3 人 u1, u2 …ほか 1 人/);
  assert.match(text, /ON DELETE CASCADE にする/);
});

test("指す行が無ければ止める物なし(今まで通り消す)", async () => {
  const { deps } = fakes({});
  assert.deepEqual(await findPendingBlockers(deps), { blockers: [], blockedUsers: 0 });
});
