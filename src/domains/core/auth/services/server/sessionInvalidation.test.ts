// src/domains/core/auth/services/server/sessionInvalidation.test.ts
//
// 全セッションの失効(invalidateSessionsForUser)の検査(DB・提供元なし。送り箱・境界・監査・行の読みは偽物):
// 境界時刻・監査・auth.revokeSessions を同じ取引で積む / 提供元がアカウントを持たない行(local・custom)は積まない /
// 取引の中で投げれば押さない / 提供元を直に呼ばない
// 実行: pnpm test src/domains/core/auth/services/server/sessionInvalidation.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

const calls: string[] = [];
const TX = { tag: "tx" };
let account: { providerType: string; providerUid: string } | null = null;
let auditFails = false;

const txTag = (tx: unknown) => (tx === TX ? "tx" : "-");

mock.module("@/domains/core/outbox/services/server", {
  namedExports: {
    // 取引の中で fn を呼び、投げなければ積んだ行を押す(本物の withOutbox と同じ順)
    withOutbox: async (fn: (scope: { tx: unknown; enqueue: (input: Record<string, unknown>) => Promise<unknown> }) => Promise<unknown>) => {
      const fresh: string[] = [];
      const value = await fn({
        tx: TX,
        enqueue: async (input) => {
          calls.push(`enqueue:${input.kind}:${JSON.stringify(input.payload)}:${String(input.idempotencyKey).startsWith("u1:")}`);
          fresh.push("job-1");
          return { id: "job-1", duplicate: false };
        },
      });
      calls.push(`kick:${fresh.join(",")}`);
      return value;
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
mock.module("@/domains/core/user/services/server/finders/findProviderAccount", {
  namedExports: {
    findProviderAccount: async (userId: string, tx?: unknown) => {
      calls.push(`read:${userId}:${txTag(tx)}`);
      return account;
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
// 提供元を直に呼べば分かるように(呼ばれないこと)
mock.module("./authPort", {
  namedExports: {
    getAuthOperations: () => {
      throw new Error("sessionInvalidation must not call the provider");
    },
  },
});

let invalidateSessionsForUser: typeof import("./sessionInvalidation").invalidateSessionsForUser;
before(async () => {
  ({ invalidateSessionsForUser } = await import("./sessionInvalidation"));
});

beforeEach(() => {
  calls.length = 0;
  account = null;
  auditFails = false;
});

test("提供元のアカウントを持つ行: 境界・監査・auth.revokeSessions を同じ取引で積み、コミットの後に押す", async () => {
  account = { providerType: "email", providerUid: "fb-1" };
  await invalidateSessionsForUser({ userId: "u1", reason: "password_change" });
  assert.deepEqual(calls, [
    "boundary:u1:tx",
    "audit:auth.session.invalidated:password_change:tx:false",
    "read:u1:tx",
    'enqueue:auth.revokeSessions:{"v":1,"accountId":"fb-1"}:true',
    "kick:job-1",
  ]);
});

test("local・custom の行は積まない(境界と監査は書く)", async () => {
  for (const providerType of ["local", "custom"]) {
    calls.length = 0;
    account = { providerType, providerUid: "local-uid" };
    await invalidateSessionsForUser({ userId: "u1", reason: "password_change" });
    assert.deepEqual(calls, ["boundary:u1:tx", "audit:auth.session.invalidated:password_change:tx:false", "read:u1:tx", "kick:"]);
  }
});

test("取引の中で投げれば押さない(投げたまま)", async () => {
  account = { providerType: "email", providerUid: "fb-1" };
  auditFails = true;
  await assert.rejects(invalidateSessionsForUser({ userId: "u1", reason: "password_change" }), /audit down/);
  assert.deepEqual(calls, ["boundary:u1:tx"]);
});
