// src/domains/core/auth/services/server/credentialStore.test.ts
//
// 口 auth の local の store(credentialStore)の検査(DB なし。user の末端のファインダー・localCredentials・身元の表を偽物に差し替え)。
// - 記録の写し: accountId = 自前の身元の subject、passwordHash = 資格のハッシュのまま、disabled = 論理削除
// - メールで引く: 自前の身元の無い利用者は null / id で引く: 身元 → 利用者
// - update: ハッシュは資格の行と users の古い列(D29)の両方へそのまま(二重にハッシュしない)、displayName・disabled は書かない、tx を渡す
// - create / delete は口から扱わない(AuthOperationUnsupportedError)
// 実行: pnpm test src/domains/core/auth/services/server/credentialStore.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

const calls: unknown[][] = [];
let user: Record<string, unknown> | null = null;
let identity: { id: string; user_id: string; issuer: string; subject: string } | null = null;
let hash: string | null = "aa:bb";

mock.module("@/domains/core/user/services/server/finders/listActiveByEmail", {
  namedExports: { listActiveByEmail: async (email: string) => (calls.push(["listActiveByEmail", email]), user ? [user] : []) },
});
mock.module("@/domains/core/user/services/server/finders/findIdentityUser", {
  namedExports: { findIdentityUser: async (id: string) => (calls.push(["findIdentityUser", id]), user) },
});
mock.module("@/domains/core/user/services/server/localCredentials", {
  namedExports: { localCredentials: { update: async (...args: unknown[]) => void calls.push(["users.update", ...args]) } },
});
mock.module("./connections/store", {
  namedExports: {
    findIdentity: async (key: { issuer: string; subject: string }) => (identity && key.issuer === "local" && key.subject === identity.subject ? identity : null),
    findIdentityOfUser: async (userId: string, issuer: string) => (identity && issuer === "local" && identity.user_id === userId ? identity : null),
    findPasswordCredential: async () => (hash ? { hash } : null),
    upsertPasswordCredential: async (...args: unknown[]) => void calls.push(["credential.upsert", ...args]),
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
  hash = "aa:bb";
  identity = { id: "idn-1", user_id: "u1", issuer: "local", subject: "uid-1" };
  user = { id: "u1", email: "admin@example.com", name: "管理者", phoneNumber: null, deletedAt: null };
});

const tx = { marker: "tx" } as never;

test("身元と資格を記録に写す(accountId = 身元の subject、ハッシュのまま、disabled = 論理削除)", async () => {
  const store = createCredentialStore(tx);
  assert.deepEqual(await store.findByEmail("admin@example.com"), {
    accountId: "uid-1",
    email: "admin@example.com",
    passwordHash: "aa:bb",
    displayName: "管理者",
    phoneNumber: null,
    disabled: false,
  });
  user = { ...user, deletedAt: new Date() };
  assert.equal((await store.findById("uid-1"))?.disabled, true);
  hash = null;
  assert.equal((await store.findById("uid-1"))?.passwordHash, null, "資格の無い自前の身元はハッシュ null");
  assert.equal(await store.findById("other"), null);
  identity = null;
  assert.equal(await store.findByEmail("admin@example.com"), null, "自前の身元の無い利用者は null");
});

test("update はハッシュを資格の行へそのまま、メール・電話は身元の利用者の行へ渡し、displayName・disabled は書かない", async () => {
  const store = createCredentialStore(tx);
  await store.update("uid-1", { passwordHash: "cc:dd", email: "new@example.com", displayName: "x", disabled: true, phoneNumber: null });
  assert.deepEqual(calls, [
    ["credential.upsert", "idn-1", "cc:dd", tx],
    ["users.update", "u1", { email: "new@example.com", phoneNumber: null }, tx],
  ]);
  calls.length = 0;
  await store.update("other", { email: "x@example.com" });
  assert.deepEqual(calls, [], "自前の身元の無い accountId は何も書かない");
});

test("create / delete は口から扱わない", async () => {
  const store = createCredentialStore();
  await assert.rejects(
    store.create({ email: "a@example.com", passwordHash: null, displayName: null, phoneNumber: null, disabled: false }),
    AuthOperationUnsupportedError,
  );
  await assert.rejects(store.delete("uid-1"), AuthOperationUnsupportedError);
});
