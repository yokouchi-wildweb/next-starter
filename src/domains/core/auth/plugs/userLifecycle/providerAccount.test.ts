// src/domains/core/auth/plugs/userLifecycle/providerAccount.test.ts
//
// userLifecycle の auth の項目 providerAccount の検査(DB・提供元なし。user の欄の読み手と口 auth は偽物)。
// - 提供元がアカウントを持たない行(local・custom = デモ利用者)は口を呼ばない
// - email の行: hardDeleting で deleteAccount、attributesChanged でメール・電話を updateAccount
// 実行: pnpm test src/domains/core/auth/plugs/userLifecycle/providerAccount.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { after, before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

import type { DbTransaction } from "@/lib/crud/server";

const calls: string[] = [];
let account: Record<string, unknown> | null = null;

mock.module("@/domains/core/user/services/server/userService", {
  namedExports: {
    userService: {
      findProviderAccount: async () => account,
    },
  },
});

let item: typeof import("./providerAccount").item;
before(async () => {
  ({ item } = await import("./providerAccount"));
  const { setAuthAdapterOverride } = await import("@/lib/authBackend/server");
  setAuthAdapterOverride({
    isConfigured: () => ({ configured: true }),
    bind: () =>
      ({
        deleteAccount: async (accountId: string) => {
          calls.push(`delete:${accountId}`);
        },
        updateAccount: async (accountId: string, input: Record<string, unknown>) => {
          calls.push(`update:${accountId}:${JSON.stringify(input)}`);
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
});

const tx = {} as DbTransaction;
const base = { userId: "u1", isDemo: false };

test("local・custom(デモ利用者)の行は hardDeleting でも attributesChanged でも口を呼ばない", async () => {
  for (const row of [
    { providerType: "local", providerUid: "local-1", email: "a@example.com", phoneNumber: null },
    { providerType: "custom", providerUid: "demo-user-1", email: null, phoneNumber: null },
  ]) {
    account = row;
    await item.hardDeleting?.tx?.({ ...base, isDemo: row.providerType === "custom" }, tx);
    await item.attributesChanged?.tx?.({ ...base, changed: ["email", "phoneNumber"] }, tx);
  }
  assert.deepEqual(calls, []);
});

test("email の行: hardDeleting で deleteAccount、attributesChanged でメールと電話を写す", async () => {
  account = { providerType: "email", providerUid: "fb-1", email: "b@example.com", phoneNumber: "+81900000000" };
  await item.hardDeleting?.tx?.(base, tx);
  await item.attributesChanged?.tx?.({ ...base, changed: ["email", "phoneNumber"] }, tx);
  assert.deepEqual(calls, [
    "delete:fb-1",
    'update:fb-1:{"email":"b@example.com"}',
    'update:fb-1:{"phoneNumber":"+81900000000"}',
  ]);
});

test("行が無い・providerUid が無い: 呼ばない", async () => {
  account = null;
  await item.hardDeleting?.tx?.(base, tx);
  account = { providerType: "google.com", providerUid: null, email: null, phoneNumber: null };
  await item.hardDeleting?.tx?.(base, tx);
  assert.deepEqual(calls, []);
});
