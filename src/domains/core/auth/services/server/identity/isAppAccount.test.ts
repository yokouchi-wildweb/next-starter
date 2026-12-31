// src/domains/core/auth/services/server/identity/isAppAccount.test.ts
//
// 提供元のアカウントの id がアプリの利用者の物かの判定(DB なし。利用者の表と身元の表は偽物)
// 実行: pnpm test src/domains/core/auth/services/server/identity/isAppAccount.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, mock, test } from "node:test";
import assert from "node:assert/strict";

const ACTIVE = "11111111-1111-4111-8111-111111111111";
const DELETED = "22222222-2222-4222-8222-222222222222";
const users = new Map([
  [ACTIVE, { id: ACTIVE, deletedAt: null }],
  [DELETED, { id: DELETED, deletedAt: new Date(0) }],
]);
const subjects = new Set(["firebase-uid-1", "33333333-3333-4333-8333-333333333333"]);
const askedUsers: string[] = [];

mock.module("@/domains/core/user/services/server/userService", {
  namedExports: {
    userService: {
      findIdentityUser: async (id: string) => {
        askedUsers.push(id);
        return users.get(id) ?? null;
      },
    },
  },
});
mock.module("../connections/store", { namedExports: { hasIdentityWithSubject: async (subject: string) => subjects.has(subject) } });

let isAppAccount: typeof import("./isAppAccount").isAppAccount;
before(async () => {
  ({ isAppAccount } = await import("./isAppAccount"));
});

test("users.id と同じ id は利用者の物(論理削除の行も)", async () => {
  assert.equal(await isAppAccount(ACTIVE), true);
  assert.equal(await isAppAccount(DELETED), true);
});

test("身元の行の subject と同じ id は利用者の物(uuid の形でも、そうでなくても)", async () => {
  assert.equal(await isAppAccount("firebase-uid-1"), true);
  assert.equal(await isAppAccount("33333333-3333-4333-8333-333333333333"), true);
});

test("知らない id は利用者の物ではない。uuid でない id は users に問い合わせない", async () => {
  assert.equal(await isAppAccount("44444444-4444-4444-8444-444444444444"), false);
  askedUsers.length = 0;
  assert.equal(await isAppAccount("stranger-uid"), false);
  assert.deepEqual(askedUsers, []);
});
