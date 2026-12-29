// src/lib/crud/storageIntegration/afterCommitQueue.test.ts
//
// 呼び手が tx を渡した物理削除の片付け(binding.afterCommit)の行き先の検査(DB なし。偽の tx・サービス・binding)。
// - 確定の後の待ち行列(@/lib/drizzle)の範囲の中: 積まれ、範囲が閉じた(確定の)後に afterCommit(cleanups) が呼ばれる
// - 範囲の外: 今どおり片付けない(掃除 cron に任せる)
// 実行: pnpm test src/lib/crud/storageIntegration/afterCommitQueue.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, test } from "node:test";
import assert from "node:assert/strict";

import { pgTable, text } from "drizzle-orm/pg-core";

const table = pgTable("t", { id: text("id").primaryKey(), image: text("image") });

const calls: unknown[] = [];

const fakeTx = {
  select: () => ({ from: () => ({ where: () => ({ for: async () => [{ id: "r1", image: "storage://x" }] }) }) }),
};

const service = {
  hardDelete: async (id: string) => {
    calls.push(`hardDelete:${id}`);
  },
} as never;

const binding = {
  fields: [{ name: "image", purpose: "t.image" }],
  afterWrite: async () => null,
  afterHardDelete: async (_tx: unknown, rows: readonly unknown[]) => ({ rows: rows.length }),
  duplicateValues: async (row: unknown) => row,
  afterCommit: async (cleanups: readonly unknown[]) => {
    calls.push({ afterCommit: cleanups });
  },
} as never;

let wrapped: { hardDelete(id: string, tx?: unknown): Promise<void> };
let runInAfterCommitScope: typeof import("@/lib/drizzle").runInAfterCommitScope;
before(async () => {
  const { applyStorageBinding } = await import("./applyStorageBinding");
  ({ runInAfterCommitScope } = await import("@/lib/drizzle"));
  wrapped = applyStorageBinding(service, {
    table: table as never,
    binding,
    useSoftDelete: false,
    conflictTarget: () => table.id as never,
  }) as never;
});

test("待ち行列の範囲の中: tx を渡した物理削除の片付けは積まれ、範囲が閉じた後に走る", async () => {
  calls.length = 0;
  await runInAfterCommitScope(async () => {
    await wrapped.hardDelete("r1", fakeTx);
    assert.deepEqual(calls, ["hardDelete:r1"], "範囲の中(確定の前)では片付けない");
  });
  assert.deepEqual(calls, ["hardDelete:r1", { afterCommit: [{ rows: 1 }] }]);
});

test("範囲の外: tx を渡した物理削除は今どおり片付けない", async () => {
  calls.length = 0;
  await wrapped.hardDelete("r1", fakeTx);
  assert.deepEqual(calls, ["hardDelete:r1"]);
});
