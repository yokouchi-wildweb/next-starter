// src/domains/core/auth/plugs/userLifecycle/providerAccount.test.ts
//
// userLifecycle の auth の項目 providerAccount と sessionInvalidation の検査(DB・提供元なし。user の欄の読み手・送り箱・監査は偽物)。
// - tx の段は送り箱に積むだけ(提供元の口を呼ばない、D58 (4))。コミットの後の押しを順番待ちに積む
// - 提供元がアカウントを持たない行(local・custom = デモ利用者)・行が無い・providerUid が無い: 積まない
// - providerAccount: hardDeleting で auth.deleteAccount(行が消える前に読んだ id)。メール・電話の写しは持たない
// - sessionInvalidation: banned / security_locked で境界・監査(同じ tx)・auth.revokeSessions、banned は auth.disableAccount(true)、
//   banned → active は auth.disableAccount(false)、ほかの遷移は何もしない
// 実行: pnpm test src/domains/core/auth/plugs/userLifecycle/providerAccount.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

import type { DbTransaction } from "@/lib/crud/server";

const calls: string[] = [];
let account: Record<string, unknown> | null = null;

mock.module("@/domains/core/user/services/server/finders/findProviderAccount", {
  namedExports: { findProviderAccount: async () => account },
});
mock.module("@/domains/core/outbox/services/server", {
  namedExports: {
    enqueueOutbox: async (_tx: unknown, input: { kind: string; payload: Record<string, unknown> }) => {
      const { v: _v, ...rest } = input.payload;
      calls.push(`enqueue:${input.kind}:${JSON.stringify(rest)}`);
      return { id: `job-${calls.length}`, duplicate: false };
    },
    kickOutbox: (ids: string[]) => void calls.push(`kick:${ids.join(",")}`),
  },
});
mock.module("@/domains/core/user/services/server/lifecycle/transaction", {
  namedExports: { queueAfterCommit: (task: { label: string }) => void calls.push(`afterCommit:${task.label}`) },
});
mock.module("@/domains/core/user/services/server/sessionBoundary", {
  namedExports: { invalidateSessionBoundary: async (userId: string, tx: unknown) => void calls.push(`boundary:${userId}:${tx ? "tx" : "-"}`) },
});
mock.module("@/domains/core/auditLog/services/server", {
  namedExports: {
    auditLogger: { record: async (entry: { action: string; metadata: { reason: string }; tx?: unknown }) => void calls.push(`audit:${entry.action}:${entry.metadata.reason}:${entry.tx ? "tx" : "-"}`) },
  },
});

let providerAccount: typeof import("./providerAccount").item;
let sessionInvalidation: typeof import("./sessionInvalidation").item;
before(async () => {
  ({ item: providerAccount } = await import("./providerAccount"));
  ({ item: sessionInvalidation } = await import("./sessionInvalidation"));
});

beforeEach(() => {
  calls.length = 0;
});

const tx = {} as DbTransaction;
const base = { userId: "u1", isDemo: false };
const status = (from: string | null, to: string) => ({ ...base, from, to, trigger: "admin" });

test("providerAccount: local・custom・行なし・providerUid なしは積まない、メール・電話の写しの段を持たない", async () => {
  for (const row of [
    { providerType: "local", providerUid: "local-1" },
    { providerType: "custom", providerUid: "demo-user-1" },
    null,
    { providerType: "google.com", providerUid: null },
  ]) {
    account = row;
    await providerAccount.hardDeleting?.tx?.(base, tx);
  }
  assert.deepEqual(calls, []);
  assert.equal(providerAccount.attributesChanged, undefined);
});

test("providerAccount: hardDeleting は auth.deleteAccount を積み、コミットの後の押しを順番待ちに積む", async () => {
  account = { providerType: "email", providerUid: "fb-1" };
  await providerAccount.hardDeleting?.tx?.(base, tx);
  assert.deepEqual(calls, ['enqueue:auth.deleteAccount:{"accountId":"fb-1"}', "afterCommit:auth/providerAccount.hardDeleting kick"]);
});

test("sessionInvalidation: banned は境界・監査(tx)・revokeSessions・disableAccount(true)、afterCommit の段は無い", async () => {
  account = { providerType: "email", providerUid: "fb-1" };
  await sessionInvalidation.statusChanged?.tx?.(status("active", "banned"), tx);
  assert.deepEqual(calls.filter((c) => !c.startsWith("afterCommit")), [
    "boundary:u1:tx",
    "audit:auth.session.invalidated:status_ban:tx",
    'enqueue:auth.revokeSessions:{"accountId":"fb-1"}',
    'enqueue:auth.disableAccount:{"accountId":"fb-1","disabled":true}',
  ]);
  assert.equal(calls.filter((c) => c.startsWith("afterCommit")).length, 2);
  assert.equal(sessionInvalidation.statusChanged?.afterCommit, undefined);
});

test("sessionInvalidation: security_locked は無効にしない、banned → active は disableAccount(false) だけ、ほかは何もしない", async () => {
  account = { providerType: "email", providerUid: "fb-1" };
  await sessionInvalidation.statusChanged?.tx?.(status("active", "security_locked"), tx);
  assert.ok(!calls.some((c) => c.includes("disableAccount")));
  assert.ok(calls.includes('enqueue:auth.revokeSessions:{"accountId":"fb-1"}'));
  calls.length = 0;
  await sessionInvalidation.statusChanged?.tx?.(status("banned", "active"), tx);
  assert.deepEqual(calls.filter((c) => !c.startsWith("afterCommit")), ['enqueue:auth.disableAccount:{"accountId":"fb-1","disabled":false}']);
  calls.length = 0;
  await sessionInvalidation.statusChanged?.tx?.(status("security_locked", "active"), tx);
  await sessionInvalidation.statusChanged?.tx?.(status("active", "withdrawn"), tx);
  assert.deepEqual(calls, []);
});

test("sessionInvalidation: 提供元のアカウントを持たない行は境界と監査だけ(積まない)", async () => {
  account = { providerType: "local", providerUid: "local-1" };
  await sessionInvalidation.statusChanged?.tx?.(status("active", "banned"), tx);
  assert.deepEqual(calls, ["boundary:u1:tx", "audit:auth.session.invalidated:status_ban:tx"]);
});
