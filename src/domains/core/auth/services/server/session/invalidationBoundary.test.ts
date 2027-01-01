// src/domains/core/auth/services/server/session/invalidationBoundary.test.ts
//
// Firebase の ID トークンをセッションに替えるとき、全セッション失効の境目(sessions_invalidated_at)より前に認証した
// トークンを拒む検査(DB・Firebase なし)。ログイン(createFirebaseSession)の道(本登録は 02-6 から登録の券で、ID トークンを受けない)。
// - 境目より前の auth_time = 401、セッションを出さない
// - Firebase の取り消しが失敗した場合 = 口 auth の照合が通っても、境目で止まる(上と同じ形)
// - 境目より後 / 境目が無い = 通る
// 口 auth は差し替え口で偽物にする(選択表 backend-selection.json の auth に依らない)。401 は照合でも出るので、境目の直前まで引いたことも確かめる
// 実行: pnpm test src/domains/core/auth/services/server/session/invalidationBoundary.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { after, before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

const BOUNDARY = new Date("2026-11-05T12:00:00Z");
const BOUNDARY_SECONDS = Math.floor(BOUNDARY.getTime() / 1000);

let authTime: number | undefined;
/** 境目の判断までに引いた物(bindVerifiedIdentity の順。findGrant の次が境目) */
const lookups: string[] = [];
const REACHED_BOUNDARY = ["findIdentity", "findIdentityUser", "findGrant"];
const issued: string[] = [];
let currentUser: Record<string, unknown> | null = null;

const chain = { from: () => chain, where: () => chain, limit: async () => (currentUser ? [currentUser] : []) };
mock.module("@/lib/drizzle", { namedExports: { executeWrite: async () => [], db: { select: () => chain } } });
mock.module("@/domains/core/user/services/server/userService", {
  namedExports: {
    userService: {
      updateLastAuthenticated: async () => {},
      findIdentityUser: async () => {
        lookups.push("findIdentityUser");
        return currentUser;
      },
    },
  },
});
// 身元の表は偽物(身元の行が在れば login の許可も在る)
mock.module("../connections/store", {
  namedExports: {
    LOGIN_USE: "login",
    findIdentity: async () => {
      lookups.push("findIdentity");
      return currentUser !== null ? { id: "idn-1", user_id: "u1" } : null;
    },
    findGrant: async () => {
      lookups.push("findGrant");
      return { id: "g-1" };
    },
    findIdentityOfUser: async () => (currentUser !== null ? { id: "idn-1", subject: "provider-uid" } : null),
    linkIdentity: async () => ({ id: "idn-1" }),
    ensureLoginGrant: async () => {},
  },
});
mock.module("../identity/linkLoginIdentity", {
  namedExports: { linkLoginIdentity: async () => ({}), linkLoginIdentityNow: async () => ({}), linkAccountIdentity: async () => null },
});

mock.module("@/lib/jwt", {
  namedExports: {
    SESSION_DEFAULT_MAX_AGE_SECONDS: 1000,
    signUserToken: async () => {
      issued.push("token");
      return { token: "t", expiresAt: new Date("2030-01-01T00:00:00Z") };
    },
  },
});
let createFirebaseSession: typeof import("../firebaseSession").createFirebaseSession;
let isBeforeSessionInvalidation: typeof import("./invalidationBoundary").isBeforeSessionInvalidation;
before(async () => {
  ({ createFirebaseSession } = await import("../firebaseSession"));
  ({ isBeforeSessionInvalidation } = await import("./invalidationBoundary"));
  const { setAuthAdapterOverride } = await import("@/lib/authBackend/server");
  // いつも照合を通す = Firebase の取り消しが失敗した(またはまだ届いていない)状態。auth_time の無いトークンは authTime: null
  setAuthAdapterOverride({
    isConfigured: () => ({ configured: true }),
    bind: () =>
      ({
        verifyCredential: async () => ({
          accountId: "provider-uid",
          email: null,
          authTime: authTime ?? null,
          issuer: "https://securetoken.google.com/test",
          method: "pwd",
        }),
      }) as unknown as import("@/lib/authBackend/server").AuthOperations,
  });
});

after(async () => {
  const { setAuthAdapterOverride } = await import("@/lib/authBackend/server");
  setAuthAdapterOverride(null);
});

beforeEach(() => {
  lookups.length = 0;
  issued.length = 0;
  mock.method(console, "error", () => {});
});

const user = (status: string, sessionsInvalidatedAt: Date | null) => ({
  id: "019a0000-0000-7000-8000-000000000003",
  role: "user",
  status,
  isDemo: false,
  name: "はなこ",
  sessionsInvalidatedAt,
});
const loginInput = { idToken: "id-token" };

const rejects401 = (promise: Promise<unknown>) =>
  assert.rejects(promise, (error: { status?: number }) => error.status === 401);

test("ログイン: 境目より前に認証したトークンは 401、セッションを出さない(Firebase の取り消しが失敗していても)", async () => {
  currentUser = user("active", BOUNDARY);
  authTime = BOUNDARY_SECONDS - 60;
  await rejects401(createFirebaseSession(loginInput));
  assert.deepEqual(lookups, REACHED_BOUNDARY);
  lookups.length = 0;
  authTime = undefined; // auth_time の無いトークンも拒む側
  await rejects401(createFirebaseSession(loginInput));
  assert.deepEqual(lookups, REACHED_BOUNDARY);
  assert.deepEqual(issued, []);
  // 同じ利用者・同じトークンでも、境目が無ければ通る = 断ったのは境目
  currentUser = user("active", null);
  assert.equal((await createFirebaseSession(loginInput)).session.token, "t");
});

test("ログイン: 境目より後(同じ秒を含む)・境目が無い = 通る", async () => {
  currentUser = user("active", BOUNDARY);
  authTime = BOUNDARY_SECONDS + 5;
  assert.equal((await createFirebaseSession(loginInput)).session.token, "t");
  authTime = BOUNDARY_SECONDS;
  assert.equal((await createFirebaseSession(loginInput)).session.token, "t");
  currentUser = user("active", null);
  authTime = BOUNDARY_SECONDS - 60;
  assert.equal((await createFirebaseSession(loginInput)).session.token, "t");
});

test("isBeforeSessionInvalidation: 秒に切り捨てて比べ、境目が無ければ false", () => {
  const at = new Date("2026-11-05T12:00:00.900Z");
  assert.equal(isBeforeSessionInvalidation(BOUNDARY_SECONDS - 1, at), true);
  assert.equal(isBeforeSessionInvalidation(BOUNDARY_SECONDS, at), false);
  assert.equal(isBeforeSessionInvalidation(0, null), false);
  assert.equal(isBeforeSessionInvalidation(0, undefined), false);
});
