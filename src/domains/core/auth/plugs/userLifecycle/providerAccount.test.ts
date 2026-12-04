// src/domains/core/auth/plugs/userLifecycle/providerAccount.test.ts
//
// userLifecycle の auth の項目 providerAccount と sessionInvalidation の検査(DB・提供元なし。user の欄の読み手・送り箱・監査は偽物)。
// - tx の段は送り箱に積むだけ(提供元の口を呼ばない、D58 (4))。コミットの後の押しを順番待ちに積む
// - 選んだ実装のアカウントは身元の表から(providerAccountOf の偽物)。持たない利用者(自前・デモ・外部ログインだけ): 積まない
// - security_locked から戻すと自前の資格のロックの状態を同じ tx で消す
// - providerAccount: hardDeleting で auth.deleteAccount(行が消える前に読んだ id)。メール・電話の写しは持たない
//   Firebase の鍵がある時はカスタムトークンのアカウント(uid = users.id)の auth.deleteCustomTokenAccount も積む(自前の実装でも)。
//   鍵が無い(local だけ)= 積まない、送り箱が閉 = 積まずに警告 1 行(物理削除は止めない)
// - ほかの利用者の行も同じアカウントを指す(古い列の provider_uid・身元の行、T106)時: 提供元へ積まず監査 auth.provider_account.call_skipped(両方の id)
// - sessionInvalidation: banned / security_locked で境界・監査(同じ tx)・auth.revokeSessions、banned は auth.disableAccount(true)、
//   banned → active は auth.disableAccount(false)、ほかの遷移は何もしない
// 実行: pnpm test src/domains/core/auth/plugs/userLifecycle/providerAccount.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

import type { DbTransaction } from "@/lib/crud/server";

const calls: string[] = [];
let account: { issuer: string; subject: string } | null = null;
/** 同じアカウントを指すほかの利用者(偽物の tx.execute が返す行) */
let holders: string[] = [];
/** Firebase の鍵がある(カスタムトークンのアカウントが作られうる) */
let firebaseKeys = false;
/** 送り箱が開いている */
let outboxOpen = true;
const warns: string[] = [];

mock.module("../../services/server/createFirebaseToken", {
  namedExports: { customTokenAccountsExist: () => firebaseKeys },
});

mock.module("../../services/server/identity/identityReads", {
  namedExports: { providerAccountOf: async () => account },
});
mock.module("../../services/server/connections/store", {
  namedExports: { clearPasswordLockStateOfUser: async (userId: string, tx: unknown) => void calls.push(`clearCredentialLock:${userId}:${tx ? "tx" : "-"}`) },
});
mock.module("@/lib/drizzle", { namedExports: { db: {} } });
mock.module("../../services/server/outboxScope", {
  namedExports: {
    enqueueInTx: async (_tx: unknown, input: { kind: string; payload: Record<string, unknown> }) => {
      const { v: _v, ...rest } = input.payload;
      calls.push(`enqueue:${input.kind}:${JSON.stringify(rest)}`);
      return { id: `job-${calls.length}`, duplicate: false };
    },
    enqueueInTxIfOpen: async (_tx: unknown, input: { kind: string; payload: Record<string, unknown> }) => {
      if (!outboxOpen) return null;
      const { v: _v, ...rest } = input.payload;
      calls.push(`enqueue:${input.kind}:${JSON.stringify(rest)}`);
      return { id: `job-${calls.length}`, duplicate: false };
    },
    kickQueued: (ids: string[]) => void calls.push(`kick:${ids.join(",")}`),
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
    auditLogger: {
      record: async (entry: { action: string; targetId: string; metadata: { reason?: string; calls?: string[]; heldBy?: string[] }; tx?: unknown }) =>
        void calls.push(
          entry.metadata.heldBy
            ? `audit:${entry.action}:${entry.targetId}:${entry.metadata.calls?.join("+")}:heldBy=${entry.metadata.heldBy.join(",")}:${entry.tx ? "tx" : "-"}`
            : `audit:${entry.action}:${entry.metadata.reason}:${entry.tx ? "tx" : "-"}`,
        ),
    },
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
  holders = [];
});

// 共有の読み(sharedAccount の otherHoldersOfAccount)は tx.execute で読む
const tx = { execute: async () => holders.map((id) => ({ user_id: id })) } as unknown as DbTransaction;
const base = { userId: "u1", isDemo: false };
const status = (from: string | null, to: string) => ({ ...base, from, to, trigger: "admin" });

test("providerAccount: 選んだ実装のアカウントが無い利用者は積まない、メール・電話の写しの段を持たない", async () => {
  account = null;
  await providerAccount.hardDeleting?.tx?.(base, tx);
  assert.deepEqual(calls, []);
  assert.equal(providerAccount.attributesChanged, undefined);
});

test("providerAccount: hardDeleting は auth.deleteAccount を積み、コミットの後の押しを順番待ちに積む", async () => {
  account = { issuer: "https://securetoken.google.com/p", subject: "fb-1" };
  await providerAccount.hardDeleting?.tx?.(base, tx);
  assert.deepEqual(calls, ['enqueue:auth.deleteAccount:{"accountId":"fb-1"}', "afterCommit:auth/providerAccount.hardDeleting kick"]);
});

test("sessionInvalidation: banned は境界・監査(tx)・revokeSessions・disableAccount(true)、afterCommit の段は無い", async () => {
  account = { issuer: "https://securetoken.google.com/p", subject: "fb-1" };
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
  account = { issuer: "https://securetoken.google.com/p", subject: "fb-1" };
  await sessionInvalidation.statusChanged?.tx?.(status("active", "security_locked"), tx);
  assert.ok(!calls.some((c) => c.includes("disableAccount")));
  assert.ok(calls.includes('enqueue:auth.revokeSessions:{"accountId":"fb-1"}'));
  calls.length = 0;
  await sessionInvalidation.statusChanged?.tx?.(status("banned", "active"), tx);
  assert.deepEqual(calls.filter((c) => !c.startsWith("afterCommit")), ['enqueue:auth.disableAccount:{"accountId":"fb-1","disabled":false}']);
  calls.length = 0;
  await sessionInvalidation.statusChanged?.tx?.(status("security_locked", "active"), tx);
  assert.deepEqual(calls, ["clearCredentialLock:u1:tx"], "管理者のロックの解除は資格のロックの状態を消すだけ");
  calls.length = 0;
  await sessionInvalidation.statusChanged?.tx?.(status("active", "withdrawn"), tx);
  assert.deepEqual(calls, []);
});

test("sessionInvalidation: 選んだ実装のアカウントを持たない利用者は境界と監査だけ(積まない)", async () => {
  account = null;
  await sessionInvalidation.statusChanged?.tx?.(status("active", "banned"), tx);
  assert.deepEqual(calls, ["boundary:u1:tx", "audit:auth.session.invalidated:status_ban:tx"]);
});

test("providerAccount: ほかの利用者の行も同じアカウントを指す(2 人が同じ (issuer, subject))時は積まず、両方の id を監査に残す", async () => {
  // boardgame-site の 019fd402 の形: 消す退会の重複 u1 が身元を持ち、生きている u2 の古い provider_uid が同じ Firebase の uid
  account = { issuer: "https://securetoken.google.com/p", subject: "fb-shared" };
  holders = ["u2"];
  await providerAccount.hardDeleting?.tx?.(base, tx);
  assert.deepEqual(calls, ["audit:auth.provider_account.call_skipped:u1:auth.deleteAccount:heldBy=u2:tx"]);
  assert.ok(!calls.some((c) => c.startsWith("enqueue:") || c.startsWith("afterCommit:")), "提供元のアカウントの削除を積まない");
});

test("sessionInvalidation: 共有のアカウントは banned でも提供元へ積まない(境界・監査はそのまま)", async () => {
  account = { issuer: "https://securetoken.google.com/p", subject: "fb-shared" };
  holders = ["u2"];
  await sessionInvalidation.statusChanged?.tx?.(status("active", "banned"), tx);
  assert.deepEqual(calls, [
    "boundary:u1:tx",
    "audit:auth.session.invalidated:status_ban:tx",
    "audit:auth.provider_account.call_skipped:u1:auth.revokeSessions+auth.disableAccount:heldBy=u2:tx",
  ]);
});

test("providerAccount: Firebase の鍵がある時はカスタムトークンのアカウント(uid = users.id)も積み、1 回で押す", async () => {
  firebaseKeys = true;
  try {
    account = { issuer: "https://securetoken.google.com/p", subject: "fb-1" };
    await providerAccount.hardDeleting?.tx?.(base, tx);
    assert.deepEqual(calls, [
      'enqueue:auth.deleteAccount:{"accountId":"fb-1"}',
      'enqueue:auth.deleteCustomTokenAccount:{"uid":"u1"}',
      "afterCommit:auth/providerAccount.hardDeleting kick",
    ]);
    // 自前の実装(選んだ実装のアカウントが無い)でも鍵があればカスタムトークンのアカウントは積む
    calls.length = 0;
    account = null;
    await providerAccount.hardDeleting?.tx?.(base, tx);
    assert.deepEqual(calls, ['enqueue:auth.deleteCustomTokenAccount:{"uid":"u1"}', "afterCommit:auth/providerAccount.hardDeleting kick"]);
  } finally {
    firebaseKeys = false;
  }
});

test("providerAccount: 鍵があっても送り箱が閉なら積まずに警告 1 行、物理削除は止めない", async () => {
  firebaseKeys = true;
  outboxOpen = false;
  const warn = mock.method(console, "warn", (line: string) => void warns.push(line));
  try {
    account = null;
    await providerAccount.hardDeleting?.tx?.(base, tx);
    assert.deepEqual(calls, []);
    assert.deepEqual(warns.map((line) => JSON.parse(line)), [{ event: "custom token account kept (outbox closed)", domain: "auth", userId: "u1" }]);
  } finally {
    warn.mock.restore();
    firebaseKeys = false;
    outboxOpen = true;
    warns.length = 0;
  }
});
