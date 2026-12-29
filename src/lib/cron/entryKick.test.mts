// cron の入口(createCronRoute)がタスクを入口の合図の範囲で包み、タスクの中で積んだ合図を終わりに出すこと。
// 実行: pnpm test src/lib/cron/entryKick.test.mts
import assert from "node:assert/strict";
import { after, mock, test } from "node:test";

import nextServer from "next/server";

import { setAppEnv } from "@/lib/appEnv";

mock.module("next/server", { namedExports: { ...nextServer, connection: async () => {} } });

const { createCronRoute } = await import("./createCronRoute.ts");
const { queueEntryKick } = await import("@/lib/drizzle");

const restoreAppEnv = setAppEnv("development");
after(restoreAppEnv);

test("cron の入口: タスクの中で積んだ合図を終わりに出す", async () => {
  const log: string[] = [];
  const route = createCronRoute({
    name: "entry-kick-probe",
    handler: async () => {
      assert.equal(queueEntryKick({ label: "k", run: async () => void log.push("kick") }), true);
      assert.deepEqual(log, []);
      return { done: true };
    },
  });
  const original = console.log;
  console.log = () => {};
  try {
    const res = await route(new Request("http://localhost/api/cron/entry-kick-probe"));
    assert.equal(res.status, 200);
  } finally {
    console.log = original;
  }
  assert.deepEqual(log, ["kick"]);
});
