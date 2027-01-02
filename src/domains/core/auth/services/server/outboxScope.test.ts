// src/domains/core/auth/services/server/outboxScope.test.ts
//
// auth の送り箱の読み(outboxScope)の検査(DB なし。門番・送り箱・db は偽物):
// 開 = 送り箱の withOutbox・enqueueOutbox を通す / 閉 = ふつうの取引で回し、積むと OutboxClosedError
// 実行: pnpm test src/domains/core/auth/services/server/outboxScope.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

const calls: string[] = [];
const TX = { tag: "tx" };
let open = true;

mock.module("@/featureGate", { namedExports: { gate: { enabled: (name: string) => name === "outbox" && open } } });
mock.module("@/lib/drizzle", {
  namedExports: {
    db: {
      transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
        calls.push("db.transaction");
        return fn(TX);
      },
    },
  },
});
mock.module("@/domains/core/outbox/services/server", {
  namedExports: {
    withOutbox: async (fn: (scope: { tx: unknown; enqueue: (input: { kind: string }) => Promise<unknown> }) => Promise<unknown>) => {
      calls.push("withOutbox");
      return fn({ tx: TX, enqueue: async (input) => (calls.push(`enqueue:${input.kind}`), { id: "o1", duplicate: false }) });
    },
    enqueueOutbox: async (_tx: unknown, input: { kind: string }) => (calls.push(`enqueueOutbox:${input.kind}`), { id: "o2", duplicate: false }),
  },
});

let scope: typeof import("./outboxScope");
before(async () => {
  scope = await import("./outboxScope");
});

beforeEach(() => {
  calls.length = 0;
  open = true;
});

const input = { kind: "auth.deleteCustomTokenAccount" as const, payload: { v: 1 }, idempotencyKey: "k" };

test("開: 送り箱の withOutbox・enqueueOutbox を通す", async () => {
  await scope.runWithOutbox(async ({ enqueue }) => enqueue(input));
  await scope.enqueueInTx(TX as never, input);
  assert.deepEqual(calls, ["withOutbox", "enqueue:auth.deleteCustomTokenAccount", "enqueueOutbox:auth.deleteCustomTokenAccount"]);
});

test("閉: ふつうの取引で回し、積まない道はそのまま動く。積むと OutboxClosedError", async () => {
  open = false;
  assert.equal(await scope.runWithOutbox(async ({ tx }) => ((tx as unknown) === TX ? "ok" : "ng")), "ok");
  await assert.rejects(
    scope.runWithOutbox(async ({ enqueue }) => enqueue(input)),
    (e: unknown) => e instanceof scope.OutboxClosedError,
  );
  await assert.rejects(scope.enqueueInTx(TX as never, input), (e: unknown) => e instanceof scope.OutboxClosedError);
  assert.deepEqual(calls, ["db.transaction", "db.transaction"]);
});
