// src/lib/crud/storageIntegration/afterCommitSink.test.ts
//
// 呼び手が tx を渡した物理削除の片付け(binding.afterCommit)の行き先の検査(DB なし。偽の tx・サービス・binding)。
// - provideCrudAfterCommit の中: sink に積まれ、走らせると afterCommit(cleanups) が呼ばれる
// - 外: 今どおり片付けない(掃除 cron に任せる)
// 実行: pnpm test src/lib/crud/storageIntegration/afterCommitSink.test.ts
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
let provideCrudAfterCommit: typeof import("./afterCommitSink").provideCrudAfterCommit;
before(async () => {
  const { applyStorageBinding } = await import("./applyStorageBinding");
  ({ provideCrudAfterCommit } = await import("./afterCommitSink"));
  wrapped = applyStorageBinding(service, {
    table: table as never,
    binding,
    useSoftDelete: false,
    conflictTarget: () => table.id as never,
  }) as never;
});

test("provideCrudAfterCommit の中: tx を渡した物理削除の片付けは sink に積まれ、呼び手が走らせる", async () => {
  calls.length = 0;
  const queued: (() => Promise<void>)[] = [];
  await provideCrudAfterCommit((task) => queued.push(task), () => wrapped.hardDelete("r1", fakeTx));
  assert.deepEqual(calls, ["hardDelete:r1"]);
  assert.equal(queued.length, 1);
  await queued[0]();
  assert.deepEqual(calls, ["hardDelete:r1", { afterCommit: [{ rows: 1 }] }]);
});

test("外: tx を渡した物理削除は今どおり片付けない", async () => {
  calls.length = 0;
  await wrapped.hardDelete("r1", fakeTx);
  assert.deepEqual(calls, ["hardDelete:r1"]);
});
