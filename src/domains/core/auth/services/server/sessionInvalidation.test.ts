// src/domains/core/auth/services/server/sessionInvalidation.test.ts
//
// 全セッションの失効(invalidateSessionsForUser)の検査(DB なし。取引・境界・監査は偽物):
// 境界時刻と監査を同じ取引で書く / 取引の中の誤りは投げたまま
// 実行: pnpm test src/domains/core/auth/services/server/sessionInvalidation.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

const calls: string[] = [];
const TX = { tag: "tx" };
let auditFails = false;

const txTag = (tx: unknown) => (tx === TX ? "tx" : "-");

mock.module("@/lib/drizzle", {
  namedExports: {
    db: {
      transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
        const value = await fn(TX);
        calls.push("commit");
        return value;
      },
    },
  },
});
mock.module("@/domains/core/user/services/server/sessionBoundary", {
  namedExports: {
    invalidateSessionBoundary: async (userId: string, tx?: unknown) => {
      calls.push(`boundary:${userId}:${txTag(tx)}`);
      return new Date();
    },
  },
});
mock.module("@/domains/core/auditLog/services/server", {
  namedExports: {
    auditLogger: {
      record: async (input: { action: string; metadata: { reason: string }; tx?: unknown; bestEffort?: boolean }) => {
        if (auditFails) throw new Error("audit down");
        calls.push(`audit:${input.action}:${input.metadata.reason}:${txTag(input.tx)}:${input.bestEffort ?? false}`);
      },
    },
  },
});
let invalidateSessionsForUser: typeof import("./sessionInvalidation").invalidateSessionsForUser;
before(async () => {
  ({ invalidateSessionsForUser } = await import("./sessionInvalidation"));
});

beforeEach(() => {
  calls.length = 0;
  auditFails = false;
});

test("境界時刻と監査を同じ取引で書く", async () => {
  await invalidateSessionsForUser({ userId: "u1", reason: "password_change" });
  assert.deepEqual(calls, ["boundary:u1:tx", "audit:auth.session.invalidated:password_change:tx:false", "commit"]);
});

test("監査を書けなければ取引ごと投げる", async () => {
  auditFails = true;
  await assert.rejects(invalidateSessionsForUser({ userId: "u1", reason: "password_change" }), /audit down/);
  assert.deepEqual(calls, ["boundary:u1:tx"]);
});
