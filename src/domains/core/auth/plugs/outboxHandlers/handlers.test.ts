// src/domains/core/auth/plugs/outboxHandlers の検査(提供元なし。口 auth は偽物): 積んだ中身で口を呼ぶ・何度届いても同じ・
// 在らないアカウントの無効化は成功・schema が版と欄を確かめる
// deleteCustomTokenAccount: カスタムトークンのアカウント(uid = users.id)を Firebase から消す。在らなくても成功(Admin SDK の Auth は偽物)
// 実行: pnpm test src/domains/core/auth/plugs/outboxHandlers/handlers.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { after, before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

const calls: string[] = [];
let missing = false;

// lib/firebase の deleteAuthUser の中身(在らない = 成功)ごと動かし、Admin SDK の Auth だけ偽物にする
mock.module("@/lib/firebase/server/app", {
  namedExports: {
    getServerAuth: () => ({
      deleteUser: async (uid: string) => {
        if (missing) throw Object.assign(new Error("no user"), { code: "auth/user-not-found" });
        calls.push(`firebaseDelete:${uid}`);
      },
    }),
  },
});

let handlers: {
  deleteAccount: typeof import("./deleteAccount").handler;
  revokeSessions: typeof import("./revokeSessions").handler;
  disableAccount: typeof import("./disableAccount").handler;
  deleteCustomTokenAccount: typeof import("./deleteCustomTokenAccount").handler;
};
before(async () => {
  const server = await import("@/lib/authBackend/server");
  server.setAuthAdapterOverride({
    isConfigured: () => ({ configured: true }),
    bind: () =>
      ({
        deleteAccount: async (id: string) => void calls.push(`delete:${id}`),
        revokeSessions: async (id: string) => void calls.push(`revoke:${id}`),
        updateAccount: async (id: string, input: Record<string, unknown>) => {
          if (missing) throw new server.AuthAccountNotFoundError();
          calls.push(`update:${id}:${JSON.stringify(input)}`);
        },
      }) as unknown as import("@/lib/authBackend/server").AuthOperations,
  });
  handlers = {
    deleteAccount: (await import("./deleteAccount")).handler,
    revokeSessions: (await import("./revokeSessions")).handler,
    disableAccount: (await import("./disableAccount")).handler,
    deleteCustomTokenAccount: (await import("./deleteCustomTokenAccount")).handler,
  };
});

after(async () => {
  const { setAuthAdapterOverride } = await import("@/lib/authBackend/server");
  setAuthAdapterOverride(null);
});

beforeEach(() => {
  calls.length = 0;
  missing = false;
});

const ctx = { id: "job-1", attempt: 1, deps: {}, requireDep: <T>(name: string): T => { throw new Error(`道具 ${name} は使わない`); } };

test("kind は auth.<動作>、中身で口を呼び、2 度届いても同じ呼び方", async () => {
  assert.deepEqual([handlers.deleteAccount.kind, handlers.revokeSessions.kind, handlers.disableAccount.kind], ["auth.deleteAccount", "auth.revokeSessions", "auth.disableAccount"]);
  for (let i = 0; i < 2; i++) {
    await handlers.deleteAccount.handle({ v: 1, accountId: "fb-1" }, ctx);
    await handlers.revokeSessions.handle({ v: 1, accountId: "fb-1" }, ctx);
    await handlers.disableAccount.handle({ v: 1, accountId: "fb-1", disabled: true }, ctx);
  }
  assert.deepEqual(calls, ["delete:fb-1", "revoke:fb-1", 'update:fb-1:{"disabled":true}', "delete:fb-1", "revoke:fb-1", 'update:fb-1:{"disabled":true}']);
});

test("disableAccount: 在らないアカウントは成功", async () => {
  missing = true;
  await handlers.disableAccount.handle({ v: 1, accountId: "gone", disabled: false }, ctx);
  assert.deepEqual(calls, []);
});

test("schema: 版 1 と欄を確かめる", () => {
  assert.equal(handlers.deleteAccount.schema.safeParse({ v: 1, accountId: "x" }).success, true);
  assert.equal(handlers.deleteAccount.schema.safeParse({ v: 2, accountId: "x" }).success, false);
  assert.equal(handlers.disableAccount.schema.safeParse({ v: 1, accountId: "x" }).success, false);
  assert.equal(handlers.revokeSessions.schema.safeParse({ v: 1, accountId: "" }).success, false);
});

test("deleteCustomTokenAccount: uid のアカウントを Firebase から消す、在らなくても成功、schema は版と uid", async () => {
  assert.equal(handlers.deleteCustomTokenAccount.kind, "auth.deleteCustomTokenAccount");
  await handlers.deleteCustomTokenAccount.handle({ v: 1, uid: "u1" }, ctx);
  assert.deepEqual(calls, ["firebaseDelete:u1"]);
  missing = true;
  await handlers.deleteCustomTokenAccount.handle({ v: 1, uid: "u1" }, ctx);
  assert.deepEqual(calls, ["firebaseDelete:u1"]);
  assert.equal(handlers.deleteCustomTokenAccount.schema.safeParse({ v: 1, uid: "u1" }).success, true);
  assert.equal(handlers.deleteCustomTokenAccount.schema.safeParse({ v: 1, uid: "" }).success, false);
});
