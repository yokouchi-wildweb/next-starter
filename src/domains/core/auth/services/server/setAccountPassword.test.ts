// src/domains/core/auth/services/server/setAccountPassword.test.ts
//
// 管理者によるパスワード設定(setAccountPassword)の振り分けの検査(DB・Firebase なし)。
// 自前の身元 = 自前の資格のハッシュ + ロックアウトの数のリセット(users と資格、同じ TX)/ メールとパスワードのアカウント = 資格の操作の 3 段
// (意図 → 口 auth の updateAccount → 閉じる。失敗は 500)/ 身元と資格は身元の表の読み(偽物)から /
// ほかの認証方式・決まり(lib passwordHash の passwordRuleSchema)に合わない値は 400、値は削らずに保存。どれも成功の後にだけセッション失効(password_change)
// 実行: pnpm test src/domains/core/auth/services/server/setAccountPassword.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { after, before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

import type { LocalCredentialRecord, LocalCredentialStore } from "@/lib/authBackend/server";

const calls: string[] = [];
let currentUser: Record<string, unknown> | null = null;
/** 身元の表の読みの偽物: 自前の身元の subject・メールとパスワードのアカウントの subject */
const accounts = { local: null as string | null, email: null as string | null };
const TX = { tag: "tx" };

// 切り替えを待つ守り(D103)は済んだものとする(守りの検査は identity/switchGate.test.ts)
mock.module("./identity/switchGate", {
  namedExports: { assertSwitchDone: async () => {}, isSwitchDone: async () => true, AuthSwitchPendingError: class extends Error {} },
});
mock.module("@/lib/drizzle", { namedExports: { db: { transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(TX) } } });
mock.module("@/domains/core/user/services/server/userService", {
  namedExports: {
    userService: {
      get: async () => currentUser,
      clearLockState: async (userId: string, tx?: unknown) => {
        calls.push(`clearLock:${userId}:${tx === TX ? "tx" : "-"}`);
      },
    },
  },
});
mock.module("./credentialStore", {
  namedExports: {
    createCredentialStore: (tx?: unknown): LocalCredentialStore => {
      const record: LocalCredentialRecord = {
        accountId: "local-uid",
        email: "a@example.test",
        passwordHash: null,
        displayName: null,
        phoneNumber: null,
        disabled: false,
      };
      return {
        findByEmail: async () => record,
        findById: async (id) => (id === "local-uid" ? record : null),
        create: async () => ({ accountId: "x" }),
        update: async (id, patch) => {
          calls.push(`store.update:${id}:${typeof patch.passwordHash === "string" && patch.passwordHash !== "pw-12345" ? "hashed" : "raw"}:${tx === TX ? "tx" : "-"}`);
        },
        delete: async () => {},
      };
    },
  },
});
// 資格の操作の意図の表は偽物(積む・閉じるを calls に残す)
mock.module("./credentials/intentStore", {
  namedExports: {
    describeIntentError: (error: unknown) => String(error),
    intentStore: {
      open: async (input: { operation: string; userId?: string | null }) => {
        calls.push(`intent.open:${input.operation}:${input.userId}`);
        return "i1";
      },
      recordAccount: async () => {},
      close: async (id: string, status: string) => void calls.push(`intent.${status}:${id}`),
      listStale: async () => [],
    },
  },
});
mock.module("./identity/identityReads", {
  namedExports: {
    localCredentialOf: async () => (accounts.local ? { identity: { id: "idn-local", subject: accounts.local }, credential: null } : null),
  },
});
mock.module("./identity/passwordAccount", {
  namedExports: { passwordAccountOf: async () => (accounts.email ? { issuer: "https://securetoken.google.com/p", subject: accounts.email } : null) },
});
mock.module("./connections/store", {
  namedExports: {
    clearPasswordLockStateOfUser: async (userId: string, tx?: unknown) => void calls.push(`clearCredentialLock:${userId}:${tx === TX ? "tx" : "-"}`),
  },
});
mock.module("./sessionInvalidation", {
  namedExports: {
    invalidateSessionsForUser: async (input: { userId: string; reason: string }) => {
      calls.push(`invalidate:${input.userId}:${input.reason}`);
    },
  },
});

let setAccountPassword: typeof import("./setAccountPassword").setAccountPassword;
let providerFails = false;
before(async () => {
  ({ setAccountPassword } = await import("./setAccountPassword"));
  const { setAuthAdapterOverride } = await import("@/lib/authBackend/server");
  setAuthAdapterOverride({
    isConfigured: () => ({ configured: true }),
    bind: () =>
      ({
        updateAccount: async (id: string, input: { password?: string }) => {
          if (providerFails) throw new Error("weak password");
          calls.push(`provider.update:${id}:${input.password}`);
        },
      }) as unknown as import("@/lib/authBackend/server").AuthOperations,
  });
});

after(async () => {
  const { setAuthAdapterOverride } = await import("@/lib/authBackend/server");
  setAuthAdapterOverride(null);
});

beforeEach(() => {
  calls.length = 0;
  providerFails = false;
});

const user = (local: string | null, email: string | null) => {
  accounts.local = local;
  accounts.email = email;
  return { id: "u1" };
};

test("自前の身元: ハッシュを書き、ロックアウトの数(users と資格)を同じ TX で戻し、失効する", async () => {
  currentUser = user("local-uid", null);
  await setAccountPassword("u1", "pw-12345");
  assert.deepEqual(calls, ["store.update:local-uid:hashed:tx", "clearLock:u1:tx", "clearCredentialLock:u1:tx", "invalidate:u1:password_change"]);
});

test("メールとパスワードのアカウント: 意図 → 口 auth の updateAccount(値は削らない、間の空白もそのまま)→ 意図を閉じる、失敗は意図を failed で閉じ 500 で失効しない", async () => {
  currentUser = user(null, "fb-uid");
  await setAccountPassword("u1", "pw 12345");
  assert.deepEqual(calls, ["intent.open:set_password:u1", "provider.update:fb-uid:pw 12345", "intent.done:i1", "invalidate:u1:password_change"]);

  calls.length = 0;
  providerFails = true;
  await assert.rejects(setAccountPassword("u1", "pw-12345"), (e: { status?: number; message?: string }) => e.status === 500 && e.message === "パスワードの更新に失敗しました");
  assert.deepEqual(calls, ["intent.open:set_password:u1", "intent.failed:i1"]);
});

test("ほかの認証方式・空・利用者なしは何も書かない", async () => {
  currentUser = user(null, null);
  await assert.rejects(setAccountPassword("u1", "pw-12345"), (e: { status?: number }) => e.status === 400);
  // 決まり(lib passwordHash の passwordRuleSchema): 先頭と末尾の空白・短い・空は 400 で何も書かない(削って通さない)
  await assert.rejects(setAccountPassword("u1", " pw-12345 "), (e: { status?: number; message?: string }) => e.status === 400 && e.message === "パスワードの先頭と末尾に空白は使えません");
  await assert.rejects(setAccountPassword("u1", "short"), (e: { status?: number }) => e.status === 400);
  await assert.rejects(setAccountPassword("u1", undefined as unknown as string), (e: { status?: number; message?: string }) => e.status === 400 && e.message === "パスワードを入力してください");
  currentUser = null;
  await assert.rejects(setAccountPassword("u1", "pw-12345"), (e: { status?: number }) => e.status === 404);
  assert.deepEqual(calls, []);
});
