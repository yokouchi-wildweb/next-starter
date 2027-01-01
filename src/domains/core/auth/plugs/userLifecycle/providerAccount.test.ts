// src/domains/core/auth/plugs/userLifecycle/providerAccount.test.ts
//
// userLifecycle の auth の項目 providerAccount と sessionInvalidation の検査(DB・提供元なし。user の欄の読み手・送り箱・監査は偽物)。
// - tx の段は送り箱に積むだけ(提供元の口を呼ばない、D58 (4))。コミットの後の押しを順番待ちに積む
// - 選んだ実装のアカウントは身元の表から(providerAccountOf の偽物)。持たない利用者(自前・デモ・外部ログインだけ): 積まない
// - security_locked から戻すと自前の資格のロックの状態を同じ tx で消す
// - providerAccount: hardDeleting で auth.deleteAccount(行が消える前に読んだ id)。メール・電話の写しは持たない
//   Firebase の鍵がある時はカスタムトークンのアカウント(uid = users.id)の auth.deleteCustomTokenAccount も積む(自前の実装でも)。
//   鍵が無い(local だけ)= 積まない、送り箱が閉 = 積まずに警告 1 行(物理削除は止めない)
//   口が local の時は以前の Firebase のアカウントの auth.deleteFormerAccount も積む(このプロジェクトの発行元だけ、uid = users.id を除く)
// - sessionInvalidation: banned / security_locked / withdrawn で境界・監査(同じ tx)・auth.revokeSessions、banned は auth.disableAccount(true)、
//   banned → active は auth.disableAccount(false)、ほかの遷移は何もしない
// 実行: pnpm test src/domains/core/auth/plugs/userLifecycle/providerAccount.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

import type { DbTransaction } from "@/lib/crud/server";

const calls: string[] = [];
let account: { issuer: string; subject: string } | null = null;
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

mock.module("../../services/server/identity/identityReads", {
  namedExports: { providerAccountOf: async () => account },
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

let providerAccount: typeof import("./providerAccount").item;
let sessionInvalidation: typeof import("./sessionInvalidation").item;
let backend: { selected: string | null };
before(async () => {
  backend = (await import("@/lib/authBackend/server")).authBackendStatus as { selected: string | null };
  ({ item: providerAccount } = await import("./providerAccount"));
  ({ item: sessionInvalidation } = await import("./sessionInvalidation"));
});

beforeEach(() => {
  calls.length = 0;
  warns.length = 0;
  backend.selected = "firebase";
  identities = [];
  projectId = "p";
});

const tx = {} as unknown as DbTransaction;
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
  assert.deepEqual(calls, ['enqueue:auth.deleteAccount:{"accountId":"fb-1"}']);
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
  assert.equal(calls.filter((c) => c.startsWith("afterCommit")).length, 0, "押すのは入口の合図(項目は積むだけ)");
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
  await sessionInvalidation.statusChanged?.tx?.(status("active", "suspended"), tx);
  assert.deepEqual(calls, []);
});

test("sessionInvalidation: withdrawn は境界・監査・revokeSessions、無効にはしない。戻る時は何もしない", async () => {
  account = { issuer: "https://securetoken.google.com/p", subject: "fb-1" };
  await sessionInvalidation.statusChanged?.tx?.(status("active", "withdrawn"), tx);
  assert.deepEqual(calls, [
    "boundary:u1:tx",
    "audit:auth.session.invalidated:status_withdrawn:tx",
    'enqueue:auth.revokeSessions:{"accountId":"fb-1"}',
  ]);
  calls.length = 0;
  await sessionInvalidation.statusChanged?.tx?.(status("withdrawn", "active"), tx);
  assert.deepEqual(calls, []);
});

test("sessionInvalidation: 選んだ実装のアカウントを持たない利用者は境界と監査だけ(積まない)", async () => {
  account = null;
  await sessionInvalidation.statusChanged?.tx?.(status("active", "banned"), tx);
  assert.deepEqual(calls, ["boundary:u1:tx", "audit:auth.session.invalidated:status_ban:tx"]);
});

test("providerAccount: Firebase の鍵がある時はカスタムトークンのアカウント(uid = users.id)も積み、1 回で押す", async () => {
  firebaseKeys = true;
  try {
    account = { issuer: "https://securetoken.google.com/p", subject: "fb-1" };
    await providerAccount.hardDeleting?.tx?.(base, tx);
    assert.deepEqual(calls, [
      'enqueue:auth.deleteAccount:{"accountId":"fb-1"}',
      'enqueue:auth.deleteCustomTokenAccount:{"uid":"u1"}',
    ]);
    // 自前の実装(選んだ実装のアカウントが無い)でも鍵があればカスタムトークンのアカウントは積む
    calls.length = 0;
    account = null;
    await providerAccount.hardDeleting?.tx?.(base, tx);
    assert.deepEqual(calls, ['enqueue:auth.deleteCustomTokenAccount:{"uid":"u1"}']);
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
    assert.deepEqual(warns.map((line) => JSON.parse(line)), [
      { event: "firebase accounts kept on hard delete", domain: "auth", reason: "outbox_closed", kinds: ["auth.deleteCustomTokenAccount"] },
    ]);
  } finally {
    warn.mock.restore();
    firebaseKeys = false;
    outboxOpen = true;
    warns.length = 0;
  }
});

/** 口が local の人の物理削除を 1 回。keys = Firebase の鍵、open = 送り箱 */
async function hardDeleteUnderLocal({ keys, open }: { keys: boolean; open: boolean }) {
  backend.selected = "local";
  account = null;
  firebaseKeys = keys;
  outboxOpen = open;
  const warn = mock.method(console, "warn", (line: string) => void warns.push(line));
  try {
    await providerAccount.hardDeleting?.tx?.(base, tx);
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
  await hardDeleteUnderLocal({ keys: true, open: true });
  assert.deepEqual(calls, [
    'enqueue:auth.deleteCustomTokenAccount:{"uid":"u1"}',
    'enqueue:auth.deleteFormerAccount:{"uid":"fb-1"}',
    'enqueue:auth.deleteFormerAccount:{"uid":"fb-2"}',
  ]);
  assert.deepEqual(warns, []);
});

test("以前の Firebase のアカウント: 送り箱が閉なら 2 つの仕事をまとめて警告 1 行、誰の事かは書かない", async () => {
  identities = [{ issuer: PROJECT, subject: "fb-1" }];
  await hardDeleteUnderLocal({ keys: true, open: false });
  assert.deepEqual(calls, []);
  assert.deepEqual(warns.map((line) => JSON.parse(line)), [
    { event: "firebase accounts kept on hard delete", domain: "auth", reason: "outbox_closed", kinds: ["auth.deleteCustomTokenAccount", "auth.deleteFormerAccount"] },
  ]);
});

test("以前の Firebase のアカウント: 鍵か projectId が無ければ警告 1 行で通す。以前の身元の無い人は何も言わない", async () => {
  const notConfigured = { event: "firebase accounts kept on hard delete", domain: "auth", reason: "firebase_not_configured", kinds: ["auth.deleteFormerAccount"] };
  identities = [{ issuer: PROJECT, subject: "fb-1" }];
  await hardDeleteUnderLocal({ keys: false, open: true });
  assert.deepEqual(calls, []);
  assert.deepEqual(warns.map((line) => JSON.parse(line)), [notConfigured]);

  warns.length = 0;
  projectId = null;
  await hardDeleteUnderLocal({ keys: true, open: true });
  assert.deepEqual(calls, ['enqueue:auth.deleteCustomTokenAccount:{"uid":"u1"}']);
  assert.deepEqual(warns.map((line) => JSON.parse(line)), [notConfigured]);

  calls.length = warns.length = 0;
  identities = [{ issuer: "local", subject: "own-1" }];
  await hardDeleteUnderLocal({ keys: false, open: true });
  assert.deepEqual([calls, warns], [[], []]);
});

test("口が firebase の間は以前のアカウントの仕事を積まない(今までの 1 つと写しだけ)", async () => {
  account = { issuer: PROJECT, subject: "fb-1" };
  identities = [{ issuer: PROJECT, subject: "fb-1" }];
  firebaseKeys = true;
  try {
    await providerAccount.hardDeleting?.tx?.(base, tx);
  } finally {
    firebaseKeys = false;
  }
  assert.deepEqual(calls, ['enqueue:auth.deleteAccount:{"accountId":"fb-1"}', 'enqueue:auth.deleteCustomTokenAccount:{"uid":"u1"}']);
});
