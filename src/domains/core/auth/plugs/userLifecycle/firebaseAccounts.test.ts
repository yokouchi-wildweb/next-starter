// src/domains/core/auth/plugs/userLifecycle/firebaseAccounts.test.ts
//
// userLifecycle の auth の項目 firebaseAccounts と sessionInvalidation の検査(DB・Firebase なし。user の欄の読み手・送り箱・監査は偽物)。
// - security_locked から戻すと自前の資格のロックの状態を同じ tx で消す
// - firebaseAccounts(hardDeleting): Firebase の鍵がある時はカスタムトークンのアカウント(uid = users.id)の auth.deleteCustomTokenAccount。
//   鍵が無い = 積まない、送り箱が閉 = 積まずに警告 1 行(物理削除は止めない)
//   以前の Firebase のアカウントの auth.deleteFormerAccount も積む(このプロジェクトの発行元だけ、uid = users.id を除く)
// - sessionInvalidation: banned / security_locked / withdrawn で境界・監査(同じ tx)、ほかの遷移は何もしない
// 実行: pnpm test src/domains/core/auth/plugs/userLifecycle/firebaseAccounts.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

import type { DbTransaction } from "@/lib/crud/server";

const calls: string[] = [];
/** Firebase の鍵がある(カスタムトークンのアカウントが作られうる) */
let firebaseKeys = false;
/** 送り箱が開いている */
let outboxOpen = true;
const warns: string[] = [];

mock.module("../../services/server/createFirebaseToken", {
  namedExports: { customTokenAccountsExist: () => firebaseKeys },
});

const PROJECT = "https://securetoken.google.com/p";
let identities: Array<{ issuer: string; subject: string }> = [];
let projectId: string | null = "p";
mock.module("@/lib/firebase/server", {
  namedExports: { firebaseProjectId: () => projectId, isFirebaseServerConfigured: () => firebaseKeys, getServerAuth: () => assert.fail("Admin SDK を起こさない") },
});

mock.module("../../services/server/connections/store", {
  namedExports: {
    listIdentitiesOfUser: async (_userId: string, tx: unknown) => (assert.ok(tx, "行が消える前の取引で読む"), identities),
    clearPasswordLockStateOfUser: async (userId: string, tx: unknown) => void calls.push(`clearCredentialLock:${userId}:${tx ? "tx" : "-"}`),
  },
});
mock.module("@/lib/drizzle", {
  namedExports: { db: {} },
});
mock.module("../../services/server/outboxScope", {
  namedExports: {
    enqueueInTxIfOpen: async (_tx: unknown, input: { kind: string; payload: Record<string, unknown> }) => {
      if (!outboxOpen) return null;
      const { v: _v, ...rest } = input.payload;
      calls.push(`enqueue:${input.kind}:${JSON.stringify(rest)}`);
      return { id: `job-${calls.length}`, duplicate: false };
    },
  },
});
mock.module("@/domains/core/user/services/server/sessionBoundary", {
  namedExports: { invalidateSessionBoundary: async (userId: string, tx: unknown) => void calls.push(`boundary:${userId}:${tx ? "tx" : "-"}`) },
});
mock.module("@/domains/core/auditLog/services/server", {
  namedExports: {
    auditLogger: {
      record: async (entry: { action: string; metadata: { reason?: string }; tx?: unknown }) =>
        void calls.push(`audit:${entry.action}:${entry.metadata.reason}:${entry.tx ? "tx" : "-"}`),
    },
  },
});

let firebaseAccounts: typeof import("./firebaseAccounts").item;
let sessionInvalidation: typeof import("./sessionInvalidation").item;
before(async () => {
  ({ item: firebaseAccounts } = await import("./firebaseAccounts"));
  ({ item: sessionInvalidation } = await import("./sessionInvalidation"));
});

beforeEach(() => {
  calls.length = 0;
  warns.length = 0;
  identities = [];
  projectId = "p";
});

const tx = {} as unknown as DbTransaction;
const base = { userId: "u1", isDemo: false };
const status = (from: string | null, to: string) => ({ ...base, from, to, trigger: "admin" });

test("firebaseAccounts: 鍵も以前の身元も無ければ積まない、メール・電話の写しの段を持たない", async () => {
  await firebaseAccounts.hardDeleting?.tx?.(base, tx);
  assert.deepEqual(calls, []);
  assert.equal(firebaseAccounts.attributesChanged, undefined);
});

test("sessionInvalidation: banned / security_locked / withdrawn は境界と監査だけ(同じ tx)、afterCommit の段は無い", async () => {
  for (const [to, reason] of [["banned", "status_ban"], ["security_locked", "status_lock"], ["withdrawn", "status_withdrawn"]]) {
    calls.length = 0;
    await sessionInvalidation.statusChanged?.tx?.(status("active", to), tx);
    assert.deepEqual(calls, ["boundary:u1:tx", `audit:auth.session.invalidated:${reason}:tx`]);
  }
  assert.equal(sessionInvalidation.statusChanged?.afterCommit, undefined);
});

test("sessionInvalidation: ロックの解除は資格のロックの状態を消すだけ、ほかの遷移は何もしない", async () => {
  await sessionInvalidation.statusChanged?.tx?.(status("security_locked", "active"), tx);
  assert.deepEqual(calls, ["clearCredentialLock:u1:tx"]);
  calls.length = 0;
  for (const [from, to] of [["banned", "active"], ["withdrawn", "active"], ["active", "suspended"]]) {
    await sessionInvalidation.statusChanged?.tx?.(status(from, to), tx);
  }
  assert.deepEqual(calls, []);
});

test("firebaseAccounts: Firebase の鍵がある時はカスタムトークンのアカウント(uid = users.id)を積む", async () => {
  await hardDelete({ keys: true, open: true });
  assert.deepEqual(calls, ['enqueue:auth.deleteCustomTokenAccount:{"uid":"u1"}']);
});

test("firebaseAccounts: 鍵があっても送り箱が閉なら積まずに警告 1 行、物理削除は止めない", async () => {
  await hardDelete({ keys: true, open: false });
  assert.deepEqual(calls, []);
  assert.deepEqual(warns.map((line) => JSON.parse(line)), [
    { event: "firebase accounts kept on hard delete", domain: "auth", reason: "outbox_closed", kinds: ["auth.deleteCustomTokenAccount"] },
  ]);
});

/** 物理削除を 1 回。keys = Firebase の鍵、open = 送り箱 */
async function hardDelete({ keys, open }: { keys: boolean; open: boolean }) {
  firebaseKeys = keys;
  outboxOpen = open;
  const warn = mock.method(console, "warn", (line: string) => void warns.push(line));
  try {
    await firebaseAccounts.hardDeleting?.tx?.(base, tx);
  } finally {
    warn.mock.restore();
    firebaseKeys = false;
    outboxOpen = true;
  }
}

test("以前の Firebase のアカウント: このプロジェクトの発行元だけを積む。ほかのプロジェクト・自前・外部ログインは積まず、uid = users.id は写しの仕事だけ", async () => {
  identities = [
    { issuer: PROJECT, subject: "fb-1" },
    { issuer: PROJECT, subject: "fb-2" },
    { issuer: PROJECT, subject: "u1" },
    { issuer: "https://securetoken.google.com/other", subject: "fb-3" },
    { issuer: "local", subject: "own-1" },
    { issuer: "https://accounts.google.com", subject: "g-1" },
  ];
  await hardDelete({ keys: true, open: true });
  assert.deepEqual(calls, [
    'enqueue:auth.deleteCustomTokenAccount:{"uid":"u1"}',
    'enqueue:auth.deleteFormerAccount:{"uid":"fb-1"}',
    'enqueue:auth.deleteFormerAccount:{"uid":"fb-2"}',
  ]);
  assert.deepEqual(warns, []);
});

test("以前の Firebase のアカウント: 送り箱が閉なら 2 つの仕事をまとめて警告 1 行、誰の事かは書かない", async () => {
  identities = [{ issuer: PROJECT, subject: "fb-1" }];
  await hardDelete({ keys: true, open: false });
  assert.deepEqual(calls, []);
  assert.deepEqual(warns.map((line) => JSON.parse(line)), [
    { event: "firebase accounts kept on hard delete", domain: "auth", reason: "outbox_closed", kinds: ["auth.deleteCustomTokenAccount", "auth.deleteFormerAccount"] },
  ]);
});

test("以前の Firebase のアカウント: 鍵か projectId が無ければ警告 1 行で通す。以前の身元の無い人は何も言わない", async () => {
  const notConfigured = { event: "firebase accounts kept on hard delete", domain: "auth", reason: "firebase_not_configured", kinds: ["auth.deleteFormerAccount"] };
  identities = [{ issuer: PROJECT, subject: "fb-1" }];
  await hardDelete({ keys: false, open: true });
  assert.deepEqual(calls, []);
  assert.deepEqual(warns.map((line) => JSON.parse(line)), [notConfigured]);

  warns.length = 0;
  projectId = null;
  await hardDelete({ keys: true, open: true });
  assert.deepEqual(calls, ['enqueue:auth.deleteCustomTokenAccount:{"uid":"u1"}']);
  assert.deepEqual(warns.map((line) => JSON.parse(line)), [notConfigured]);

  calls.length = warns.length = 0;
  identities = [{ issuer: "local", subject: "own-1" }];
  await hardDelete({ keys: false, open: true });
  assert.deepEqual([calls, warns], [[], []]);
});
