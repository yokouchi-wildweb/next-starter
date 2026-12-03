// src/domains/core/auth/services/server/setAccountPassword.test.ts
//
// 管理者によるパスワード設定(setAccountPassword)の振り分けの検査(DB・Firebase なし)。
// local = 自前の資格のハッシュ + ロックアウトの数のリセット(同じ TX)/ email = 資格の操作の 3 段(意図 → 口 auth の updateAccount → 閉じる。失敗は 500)/
// ほかの認証方式・空は 400。どれも成功の後にだけセッション失効(password_change)
// 実行: pnpm test src/domains/core/auth/services/server/setAccountPassword.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { after, before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

import type { LocalCredentialRecord, LocalCredentialStore } from "@/lib/authBackend/server";

const calls: string[] = [];
let currentUser: Record<string, unknown> | null = null;
const TX = { tag: "tx" };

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
          calls.push(`store.update:${id}:${typeof patch.passwordHash === "string" && patch.passwordHash !== "pw-1234" ? "hashed" : "raw"}:${tx === TX ? "tx" : "-"}`);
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

const user = (providerType: string, providerUid: string) => ({ id: "u1", providerType, providerUid });

test("local: ハッシュを書き、ロックアウトの数を同じ TX で戻し、失効する", async () => {
  currentUser = user("local", "local-uid");
  await setAccountPassword("u1", "  pw-1234  ");
  assert.deepEqual(calls, ["store.update:local-uid:hashed:tx", "clearLock:u1:tx", "invalidate:u1:password_change"]);
});

test("email: 意図 → 口 auth の updateAccount(trim 済み)→ 意図を閉じる、失敗は意図を failed で閉じ 500 で失効しない", async () => {
  currentUser = user("email", "fb-uid");
  await setAccountPassword("u1", " pw-1234 ");
  assert.deepEqual(calls, ["intent.open:set_password:u1", "provider.update:fb-uid:pw-1234", "intent.done:i1", "invalidate:u1:password_change"]);

  calls.length = 0;
  providerFails = true;
  await assert.rejects(setAccountPassword("u1", "pw-1234"), (e: { status?: number; message?: string }) => e.status === 500 && e.message === "パスワードの更新に失敗しました");
  assert.deepEqual(calls, ["intent.open:set_password:u1", "intent.failed:i1"]);
});

test("ほかの認証方式・空・利用者なしは何も書かない", async () => {
  currentUser = user("google.com", "g-uid");
  await assert.rejects(setAccountPassword("u1", "pw-1234"), (e: { status?: number }) => e.status === 400);
  await assert.rejects(setAccountPassword("u1", "   "), (e: { status?: number; message?: string }) => e.status === 400 && e.message === "パスワードを入力してください");
  currentUser = null;
  await assert.rejects(setAccountPassword("u1", "pw-1234"), (e: { status?: number }) => e.status === 404);
  assert.deepEqual(calls, []);
});
