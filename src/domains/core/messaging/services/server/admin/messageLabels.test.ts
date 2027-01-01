// 連絡の名前の引き(./messageLabels.ts)の検査
// 実行: pnpm test src/domains/core/messaging/services/server/admin/messageLabels.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import type { MessageRegistryEntry } from "@/lib/messaging";

import { createMessageLabelReader } from "./messageLabels";

test("読めなければ null、次に読み直す。読めた後は読まない。上書きの名前が勝つ。無い鍵は null", async () => {
  let reads = 0;
  const entry = {
    key: "a.b",
    definition: async () => {
      reads += 1;
      if (reads === 1) throw new Error("chunk");
      return { message: { label: "元の名前" } };
    },
    override: async () => ({ messageOverride: { label: "上書きの名前" } }),
  } as unknown as MessageRegistryEntry;
  const label = createMessageLabelReader({ "a.b": entry });
  assert.equal(await label("a.b"), null);
  assert.equal(await label("a.b"), "上書きの名前");
  assert.equal(await label("a.b"), "上書きの名前");
  assert.equal(reads, 2);
  assert.equal(await label("nobody"), null);
});
