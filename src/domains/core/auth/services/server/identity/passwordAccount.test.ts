// src/domains/core/auth/services/server/identity/passwordAccount.test.ts
// パスワードを持つ人の 1 つの判断(偽物の口と身元、DB 不要): 口の hasPassword だけを読む。Google がつながった Firebase のアカウントも
// パスワードを足せば持つ人(つないだ外部の提供元の有無では決めない)
// 実行: pnpm test src/domains/core/auth/services/server/identity/passwordAccount.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

const account = { issuer: "https://securetoken.google.com/p", subject: "fb-1" };
const state = {
  held: account as typeof account | null,
  remote: null as { linkedProviders: Array<{ providerId: string; uid: string }>; hasPassword: boolean } | null,
};
beforeEach(() => {
  state.held = account;
  state.remote = { linkedProviders: [], hasPassword: true };
});

mock.module("../authPort", {
  namedExports: {
    getAuthOperations: () => ({
      getAccount: async (accountId: string) =>
        state.remote ? { accountId, email: "a@example.com", phoneNumber: null, disabled: false, ...state.remote } : null,
    }),
  },
});
mock.module("./identityReads", { namedExports: { providerAccountOf: async () => state.held } });

let passwordAccountOf: typeof import("./passwordAccount").passwordAccountOf;
before(async () => {
  ({ passwordAccountOf } = await import("./passwordAccount"));
});

test("メールとパスワードで作ったアカウントは持つ人", async () => {
  assert.deepEqual(await passwordAccountOf("u1"), account);
});

test("Google でつないだだけのアカウントは持たない、パスワードを足せば持つ人", async () => {
  state.remote = { linkedProviders: [{ providerId: "google.com", uid: "g-1" }], hasPassword: false };
  assert.equal(await passwordAccountOf("u1"), null);
  state.remote = { linkedProviders: [{ providerId: "google.com", uid: "g-1" }], hasPassword: true };
  assert.deepEqual(await passwordAccountOf("u1"), account);
});

test("選んだ実装のアカウントが無い・提供元に在らないは null", async () => {
  state.held = null;
  assert.equal(await passwordAccountOf("u1"), null);
  state.held = account;
  state.remote = null;
  assert.equal(await passwordAccountOf("u1"), null);
});
