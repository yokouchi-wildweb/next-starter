// 入口(createApiRoute)が handler を入口の合図の範囲で包み、handler の中で積んだ合図を handler の後に出すこと(throw でも)。
// cron の入口は src/lib/cron/entryKick.test.mts、task の走らせ手は scripts/runner/task/run.ts の runInFreeze。
// 実行: pnpm test src/lib/routeFactory/entryKick.test.mts
import assert from "node:assert/strict";
import { mock, test } from "node:test";

import nextServer, { NextRequest } from "next/server";

mock.module("next/server", { namedExports: { ...nextServer, connection: async () => {} } });

const { createRouteFactories } = await import("./createRouteFactories.ts");
const { queueEntryKick } = await import("@/lib/drizzle");

const factories = () =>
  createRouteFactories<Record<string, unknown>, any, any, any>({
    rateLimit: { checkRateLimit: async () => ({ allowed: true, resetAt: new Date() }) },
    user: { resolveUser: async () => null as never, resolveTokenSession: async () => null, evaluateAccess: () => "granted", availableStatuses: ["active"] },
    device: { authenticateRequestDevice: async () => null, syncPairedDeviceCookie: (response) => response, checkPairedDeviceRateLimit: async () => null, pairedDeviceErrorResponse: () => null },
    domains: {},
  });

test("createApiRoute: handler の中で積んだ合図を handler の後に出す(throw でも)", async () => {
  const log: string[] = [];
  const ok = factories().createApiRoute({ operation: "POST /api/x", operationType: "write", access: "public" }, async () => {
    assert.equal(queueEntryKick({ label: "k", run: async () => void log.push("kick") }), true);
    assert.deepEqual(log, [], "handler の途中では出さない");
    return { ok: true };
  });
  const res = await ok(new NextRequest("http://localhost/api/x", { method: "POST" }), { params: Promise.resolve({}) });
  assert.equal(res.status, 200);
  assert.deepEqual(log, ["kick"]);

  const failing = factories().createApiRoute({ operation: "POST /api/y", operationType: "write", access: "public" }, async () => {
    queueEntryKick({ label: "k", run: async () => void log.push("kick2") });
    throw new Error("after write");
  });
  const failed = await failing(new NextRequest("http://localhost/api/y", { method: "POST" }), { params: Promise.resolve({}) });
  assert.equal(failed.status, 500);
  assert.deepEqual(log, ["kick", "kick2"]);
});
