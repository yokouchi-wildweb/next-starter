// src/domains/core/auth/services/server/setAccountPassword.test.ts
//
// 管理者によるパスワード設定(setAccountPassword)の振り分けの検査(DB なし)。
// 自前の身元・以前の土台の人 = 自前の資格のハッシュ + ロックアウトの数のリセット(同じ TX)/ 身元と資格は身元の表の読み(偽物)から /
// ほかの認証方式・決まり(lib passwordHash の passwordRuleSchema)に合わない値は 400、値は削らずに保存。どれも成功の後にだけセッション失効(password_change)
// 実行: pnpm test src/domains/core/auth/services/server/setAccountPassword.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

const calls: string[] = [];
let currentUser: Record<string, unknown> | null = null;
/** 身元の表の読みの偽物: 自前の身元の subject・以前の土台の人か */
const accounts = { local: null as string | null, former: false };
const TX = { tag: "tx" };

mock.module("@/lib/drizzle", { namedExports: { db: { transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(TX) } } });
mock.module("@/domains/core/user/services/server/userService", {
  namedExports: {
    userService: {
      get: async () => currentUser,
    },
  },
});
// 自前の資格の書き込みは偽物(本物は identity/ownCredential.db.test.ts)
mock.module("./identity/ownCredential", {
  namedExports: {
    giveOwnCredential: async (input: { userId: string; hash: string; overwrite: boolean }, tx: unknown) => {
      const form = input.hash.startsWith("$argon2id$") ? "hashed" : "raw";
      calls.push(`own:${input.userId}:${form}:${input.overwrite ? "overwrite" : "keep"}:${tx === TX ? "tx" : "-"}`);
      return { identity: { issuer: "local", subject: accounts.local ?? "new-own" }, written: true };
    },
  },
});
mock.module("./identity/formerAccount", {
  namedExports: { formerAccountOf: async () => (accounts.former ? { issuer: "https://securetoken.google.com/p", subject: "old-fb" } : null) },
});
mock.module("./identity/identityReads", {
  namedExports: {
    localCredentialOf: async () => (accounts.local ? { identity: { id: "idn-local", subject: accounts.local }, credential: null } : null),
  },
});
mock.module("./connections/store", {
  namedExports: {
    clearPasswordLockStateOfUser: async (userId: string, tx?: unknown) => void calls.push(`clearCredentialLock:${userId}:${tx === TX ? "tx" : "-"}`),
  },
});
mock.module("./loginLimit", { namedExports: { clearLoginFailures: async (email: string) => void calls.push(`clearLoginFailures:${email}`) } });
mock.module("./sessionInvalidation", {
  namedExports: {
    invalidateSessionsForUser: async (input: { userId: string; reason: string }) => {
      calls.push(`invalidate:${input.userId}:${input.reason}`);
    },
  },
});

let setAccountPassword: typeof import("./setAccountPassword").setAccountPassword;
before(async () => {
  ({ setAccountPassword } = await import("./setAccountPassword"));
});

beforeEach(() => {
  calls.length = 0;
  accounts.former = false;
});

const user = (local: string | null) => {
  accounts.local = local;
  return { id: "u1", email: "a@example.test" };
};

test("自前の身元: ハッシュを書き、ロックアウトの数(users と資格)を同じ TX で戻し、そのメールのログインの失敗の数を消し、失効する", async () => {
  currentUser = user("local-uid");
  assert.deepEqual(await setAccountPassword("u1", "pw-12345"), { issuer: "local", subject: "local-uid" });
  assert.deepEqual(calls, ["own:u1:hashed:overwrite:tx", "clearCredentialLock:u1:tx", "clearLoginFailures:a@example.test", "invalidate:u1:password_change"]);
});

test("以前の土台の人: 自前の身元の人と同じ道で資格を作り、返すのは新しい自前の身元", async () => {
  currentUser = user(null);
  accounts.former = true;
  assert.deepEqual(await setAccountPassword("u1", "pw-12345"), { issuer: "local", subject: "new-own" });
  assert.deepEqual(calls, ["own:u1:hashed:overwrite:tx", "clearCredentialLock:u1:tx", "clearLoginFailures:a@example.test", "invalidate:u1:password_change"]);
});

test("ほかの認証方式・空・利用者なしは何も書かない", async () => {
  currentUser = user(null);
  await assert.rejects(setAccountPassword("u1", "pw-12345"), (e: { status?: number }) => e.status === 400);
  // 決まり(lib passwordHash の passwordRuleSchema): 先頭と末尾の空白・短い・空は 400 で何も書かない(削って通さない)
  await assert.rejects(setAccountPassword("u1", " pw-12345 "), (e: { status?: number; message?: string }) => e.status === 400 && e.message === "パスワードの先頭と末尾に空白は使えません");
  await assert.rejects(setAccountPassword("u1", "short"), (e: { status?: number }) => e.status === 400);
  await assert.rejects(setAccountPassword("u1", undefined as unknown as string), (e: { status?: number; message?: string }) => e.status === 400 && e.message === "パスワードを入力してください");
  currentUser = null;
  await assert.rejects(setAccountPassword("u1", "pw-12345"), (e: { status?: number }) => e.status === 404);
  assert.deepEqual(calls, []);
});
