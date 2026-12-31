// src/domains/core/auth/services/server/firebaseSession.lastAuth.test.ts
//
// メール + パスワードのログイン(createFirebaseSession)の最終ログインの更新の検査(DB・Firebase なし。口 auth は差し替え口で偽物)。
// 他のログインと同じ userService.updateLastAuthenticated(ip)を使う(user_login_events の記録・ロックアウトの数の解除)。
// 拒否(401・403)なら呼ばない。手段が pwd でない・分からない証明は、利用者を引く前に 401(./passwordIdToken.ts)。トークンは通常の maxAge。手段 pwd はメール + パスワードの判断(./emailPassword.ts、偽物)が断れば 403 email_password_closed
// 実行: pnpm test src/domains/core/auth/services/server/firebaseSession.lastAuth.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { after, before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

const calls: string[] = [];
let currentUser: Record<string, unknown> | null = null;
let method: string | null = "pwd";
// メール + パスワードの判断の偽物(判断そのものは emailPassword.test.ts): 管理者はいつも、ほかはスイッチ
let switchOn = true;
class FakeClosedError extends Error {
  readonly status = 403;
  readonly code = "email_password_closed";
}
mock.module("./emailPassword", {
  namedExports: { emailPasswordOpenFor: (role: string) => role === "admin" || switchOn, EmailPasswordClosedError: FakeClosedError },
});

// 利用者は確かめた身元を結ぶ bindVerifiedIdentity が身元の表(偽物)→ userService.findIdentityUser で引く → currentUser
// 身元の表は偽物(身元の行が在れば login の許可も在る)
mock.module("./connections/store", {
  namedExports: {
    LOGIN_USE: "login",
    findIdentity: async () => {
      calls.push("findIdentity");
      return currentUser !== null ? { id: "idn-1", user_id: "u1" } : null;
    },
    findGrant: async () => ({ id: "g-1" }),
    findIdentityOfUser: async () => (currentUser !== null ? { id: "idn-1", subject: "provider-uid" } : null),
    linkIdentity: async () => ({ id: "idn-1" }),
    ensureLoginGrant: async () => {},
  },
});
mock.module("./identity/linkLoginIdentity", {
  namedExports: { linkLoginIdentity: async () => ({}), linkLoginIdentityNow: async () => ({}), linkAccountIdentity: async () => null },
});

mock.module("@/domains/core/user/services/server/userService", {
  namedExports: {
    userService: {
      findIdentityUser: async () => currentUser,
      updateLastAuthenticated: async (userId: string, options?: { ip?: string }) => {
        calls.push(`lastAuth:${userId}:${options?.ip ?? "-"}`);
      },
    },
  },
});
mock.module("@/lib/jwt", {
  namedExports: {
    SESSION_DEFAULT_MAX_AGE_SECONDS: 1000,
    signUserToken: async () => {
      calls.push("token");
      return { token: "t", expiresAt: new Date("2030-01-01T00:00:00Z") };
    },
  },
});

let createFirebaseSession: typeof import("./firebaseSession").createFirebaseSession;
before(async () => {
  ({ createFirebaseSession } = await import("./firebaseSession"));
  const { setAuthAdapterOverride } = await import("@/lib/authBackend/server");
  // 口 auth の偽物: idToken をいつも provider-uid の身元として通す
  setAuthAdapterOverride({
    isConfigured: () => ({ configured: true }),
    bind: () =>
      ({
        verifyCredential: async () => ({ accountId: "provider-uid", email: null, authTime: null, issuer: "https://securetoken.google.com/test", method }),
      }) as unknown as import("@/lib/authBackend/server").AuthOperations,
  });
});

after(async () => {
  const { setAuthAdapterOverride } = await import("@/lib/authBackend/server");
  setAuthAdapterOverride(null);
});

beforeEach(() => {
  calls.length = 0;
  method = "pwd";
  switchOn = true;
  mock.method(console, "error", () => {});
});

const row = (status: string) => ({
  id: "019a0000-0000-7000-8000-000000000002",
  role: "user",
  status,
  isDemo: false,
  name: "はなこ",
});
const input = { idToken: "id-token", ip: "198.51.100.7" };

test("許可: updateLastAuthenticated(ip)を呼び、通常の maxAge のトークン", async () => {
  currentUser = row("active");
  const result = await createFirebaseSession(input);
  assert.deepEqual(calls, ["findIdentity", `lastAuth:${row("active").id}:198.51.100.7`, "token"]);
  assert.equal(result.session.maxAge, 1000);
  assert.equal(result.requiresReactivation, false);
  currentUser = row("inactive");
  assert.equal((await createFirebaseSession(input)).requiresReactivation, true);
});

test("拒否(withdrawn・security_locked)は最終ログインを更新しない", async () => {
  for (const status of ["withdrawn", "security_locked"]) {
    currentUser = row(status);
    await assert.rejects(createFirebaseSession(input));
  }
  assert.deepEqual(calls, ["findIdentity", "findIdentity"]);
});

test("手段が pwd でない・分からない証明は 401 で、利用者を引かず、最終ログインもセッションも書かない", async () => {
  currentUser = row("active");
  for (const refused of ["sms", "link", "oauth", "token", null]) {
    method = refused;
    await assert.rejects(
      createFirebaseSession(input),
      (error: { status?: number; message?: string }) => error.status === 401 && error.message === "認証情報の検証に失敗しました",
      `method ${refused}`,
    );
  }
  // 管理者も、メール + パスワードのスイッチが切の時も同じ
  method = "sms";
  currentUser = { ...row("active"), role: "admin" };
  await assert.rejects(createFirebaseSession(input), (error: { status?: number }) => error.status === 401);
  switchOn = false;
  currentUser = row("active");
  await assert.rejects(createFirebaseSession(input), (error: { status?: number }) => error.status === 401);
  assert.deepEqual(calls, []);
});

test("スイッチが切: 一般の利用者の手段 pwd は 403 email_password_closed で最終ログインを更新しない。管理者は通る", async () => {
  switchOn = false;
  currentUser = row("active");
  await assert.rejects(createFirebaseSession(input), (error: unknown) => error instanceof FakeClosedError);
  assert.deepEqual(calls, ["findIdentity"]);
  currentUser = { ...row("active"), role: "admin" };
  await createFirebaseSession(input);
  assert.deepEqual(calls.slice(1), ["findIdentity", `lastAuth:${row("active").id}:198.51.100.7`, "token"]);
});

test("口 auth が自前(local)なら、Firebase の ID トークンは 401。利用者を引かず、何も書かない", async () => {
  const { createLocalAuthOperations, getAuthAdapter, setAuthAdapterOverride } = await import("@/lib/authBackend/server");
  const fake = getAuthAdapter();
  setAuthAdapterOverride({ isConfigured: () => ({ configured: true }), bind: createLocalAuthOperations });
  try {
    currentUser = row("active");
    await assert.rejects(createFirebaseSession(input), (error: { status?: number }) => error.status === 401);
    assert.deepEqual(calls, []);
  } finally {
    setAuthAdapterOverride(fake);
  }
});
