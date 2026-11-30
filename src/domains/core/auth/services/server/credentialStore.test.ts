// src/domains/core/auth/services/server/credentialStore.test.ts
//
// 口 auth の local の store(credentialStore)の検査(DB なし。user の公開の localCredentials を偽物に差し替え)。
// - 行 → 記録の写し(accountId = provider_uid、passwordHash = local_password のまま、disabled = 論理削除)
// - update はハッシュをそのまま渡し(二重にハッシュしない)、displayName・disabled は書かない、tx を渡す
// - create / delete は口から扱わない(AuthOperationUnsupportedError)
// 実行: pnpm test src/domains/core/auth/services/server/credentialStore.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

const calls: unknown[][] = [];
let row: Record<string, unknown> | null = null;

mock.module("@/domains/core/user/services/server/userService", {
  namedExports: {
    userService: {
      localCredentials: {
        findByEmail: async (...args: unknown[]) => {
          calls.push(["findByEmail", ...args]);
          return row;
        },
        findByProviderUid: async (...args: unknown[]) => {
          calls.push(["findByProviderUid", ...args]);
          return row;
        },
        update: async (...args: unknown[]) => {
          calls.push(["update", ...args]);
        },
      },
    },
  },
});

let createCredentialStore: typeof import("./credentialStore").createCredentialStore;
let AuthOperationUnsupportedError: typeof import("@/lib/authBackend/server").AuthOperationUnsupportedError;
before(async () => {
  ({ createCredentialStore } = await import("./credentialStore"));
  ({ AuthOperationUnsupportedError } = await import("@/lib/authBackend/server"));
});

beforeEach(() => {
  calls.length = 0;
  row = {
    id: "u1",
    providerType: "local",
    providerUid: "uid-1",
    email: "admin@example.com",
    localPassword: "aa:bb",
    name: "管理者",
    phoneNumber: null,
    deletedAt: null,
  };
});

const tx = { marker: "tx" } as never;

test("行を記録に写す(accountId = provider_uid、ハッシュのまま、disabled = 論理削除)", async () => {
  const store = createCredentialStore(tx);
  assert.deepEqual(await store.findByEmail("admin@example.com"), {
    accountId: "uid-1",
    email: "admin@example.com",
    passwordHash: "aa:bb",
    displayName: "管理者",
    phoneNumber: null,
    disabled: false,
  });
  row = { ...row, deletedAt: new Date() };
  assert.equal((await store.findById("uid-1"))?.disabled, true);
  row = null;
  assert.equal(await store.findById("uid-1"), null);
  assert.deepEqual(calls, [
    ["findByEmail", "admin@example.com", tx],
    ["findByProviderUid", "uid-1", tx],
    ["findByProviderUid", "uid-1", tx],
  ]);
});

test("update はハッシュをそのまま渡し、displayName・disabled は書かない", async () => {
  const store = createCredentialStore(tx);
  await store.update("uid-1", { passwordHash: "cc:dd", email: "new@example.com", displayName: "x", disabled: true, phoneNumber: null });
  assert.deepEqual(calls, [["update", "uid-1", { email: "new@example.com", localPasswordHash: "cc:dd", phoneNumber: null }, tx]]);
});

test("create / delete は口から扱わない", async () => {
  const store = createCredentialStore();
  await assert.rejects(
    store.create({ email: "a@example.com", passwordHash: null, displayName: null, phoneNumber: null, disabled: false }),
    AuthOperationUnsupportedError,
  );
  await assert.rejects(store.delete("uid-1"), AuthOperationUnsupportedError);
});
