// src/domains/core/auth/services/server/localLogin.rehash.test.ts
//
// 自前のログインでのパスワードのハッシュの書き換えの検査(DB・Firebase なし。lib passwordHash は本物、資格の行は偽物)。
// - 古い形はログインの成功の後に 1 回だけ今の形になる / 今の形は書かない
// - 照合の後にハッシュが変わっていたら触らない / 書き換えの失敗でもログインは通り、記録はエラーの名前だけ
// - Firebase から持ち込んだ形も今の形になる / その鍵の誤りはパスワード違いと数えず、応答は一般の障害の文だけ
// - 断ったログイン(パスワード違い・退会者・login の許可なし)は書き換えない
// 実行: pnpm test src/domains/core/auth/services/server/localLogin.rehash.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

import nextServer, { NextRequest } from "next/server";

const PASSWORD = "pw-fixture-123";
/** PASSWORD の古い形(固定の値) */
const OLD =
  "00112233445566778899aabbccddeeff:e137f000ebad2f114d8060a4e3008c83dd99f29c703b7bed69bc1ab3ce7efca77535284432577a050588a2cea8d0eafe47d08e2c9fd125a4a09296977643776a";

/** Firebase の公開の見本(https://github.com/firebase/scrypt の README.md)の鍵・パスワード・塩・ハッシュ */
const FIREBASE_ENV = {
  FIREBASE_PASSWORD_HASH_SIGNER_KEY: "jxspr8Ki0RYycVU8zykbdLGjFQ3McFUH0uiiTvC8pVMXAn210wjLNmdZJzxUECKbm0QsEmYUSDzZvpjeJ9WmXA==",
  FIREBASE_PASSWORD_HASH_SALT_SEPARATOR: "Bw==",
  FIREBASE_PASSWORD_HASH_ROUNDS: "8",
  FIREBASE_PASSWORD_HASH_MEM_COST: "14",
};
const FIREBASE_PASSWORD = "user1password";
const FIREBASE_SAMPLE = {
  salt: "42xEC+ixf3L2lw==",
  hash: "lSrfV15cpx95/sZS2W9c9Kp6i/LVgQNDNC/qzrCnh1SAyZvqmZqAjTdn3aoItz+VHjoZilo78198JAdRuid5lQ==",
};

const user = { id: "u-admin", role: "admin", status: "active", email: "a@example.test" };
const state = {
  /** 資格の行のハッシュ */
  hash: OLD,
  /** 照合と書き換えの間に入る変更 */
  changedMeanwhile: null as string | null,
  replaceError: null as Error | null,
  bound: true,
  replaceCalls: 0,
  /** 戻した試し・監査に残した失敗・回数の制限に数えた失敗 */
  returned: 0,
  failures: 0,
  counted: 0,
};

// API の入口の芯が待つ connection() は、Next のリクエストの外では投げるので空にする
mock.module("next/server", { namedExports: { ...nextServer, connection: async () => {} } });

mock.module("@/lib/firebase/server", { namedExports: { isFirebaseServerConfigured: () => false, getServerAuth: () => assert.fail() } });
mock.module("./createFirebaseToken", { namedExports: { customTokenAccountsExist: () => false } });
mock.module("./credentialStore", { namedExports: { findLocalUserByEmail: async () => ({ user }) } });
mock.module("./emailPassword", { namedExports: { ownPasswordOpenFor: () => true } });
mock.module("@/domains/core/user/services/server/userService", {
  namedExports: {
    userService: {
      updateLastAuthenticated: async () => {},
    },
  },
});
mock.module("./identity/identityReads", {
  namedExports: {
    localCredentialOf: async () => ({
      identity: { id: "idn-1", subject: "loc-admin" },
      credential: { hash: state.hash, failed_login_count: 0, locked_until: null, last_failed_login_at: null },
    }),
  },
});
mock.module("./identity", { namedExports: { bindVerifiedIdentity: async () => (state.bound ? { user } : null) } });
mock.module("./connections/store", {
  namedExports: {
    takePasswordAttempt: async (_id: string, decide: (state: unknown, now: Date) => { decision: unknown }) => ({
      credential: { hash: state.hash, failed_login_count: 0, locked_until: null, last_failed_login_at: null },
      decision: decide({ failedLoginCount: 0, lockedUntil: null, lastFailedLoginAt: null }, new Date()).decision,
    }),
    returnPasswordAttempt: async () => void (state.returned += 1),
    writePasswordLockState: async () => {},
    replacePasswordHash: async (identityId: string, { verifiedHash, newHash }: { verifiedHash: string; newHash: string }) => {
      state.replaceCalls += 1;
      assert.equal(identityId, "idn-1");
      if (state.replaceError) throw state.replaceError;
      if (state.changedMeanwhile) state.hash = state.changedMeanwhile;
      if (state.hash !== verifiedHash) return false;
      state.hash = newHash;
      return true;
    },
  },
});
mock.module("@/domains/core/auditLog/services/server", { namedExports: { auditLogger: { record: async () => {} } } });
mock.module("@/domains/core/messaging/services/server", { namedExports: { messagingService: { sendMessage: async () => ({ deliveries: [] }) } } });
mock.module("./loginLimit", { namedExports: { assertLoginNotLimited: async () => {}, countLoginFailure: async () => void (state.counted += 1), clearLoginFailures: async () => {} } });
mock.module("./lockout/notice", { namedExports: { noticeTime: () => "", notifyFirstShortLock: async () => {} } });
mock.module("./loginAudit", { namedExports: { recordLoginFailure: async () => void (state.failures += 1) } });
mock.module("./session/establishSession", {
  namedExports: {
    issueBoundSessionToken: async () => ({ sessionUser: { userId: user.id }, token: "jwt", expiresAt: new Date("2030-01-01T00:00:00Z"), maxAge: 1000 }),
  },
});

let localLogin: typeof import("./localLogin").localLogin;
let verifyPassword: typeof import("@/lib/passwordHash/server").verifyPassword;
let imported = "";
before(async () => {
  ({ localLogin } = await import("./localLogin"));
  const passwordHash = await import("@/lib/passwordHash/server");
  verifyPassword = passwordHash.verifyPassword;
  imported = passwordHash.makeFirebaseScryptHash(FIREBASE_SAMPLE, {
    signerKey: FIREBASE_ENV.FIREBASE_PASSWORD_HASH_SIGNER_KEY,
    saltSeparator: FIREBASE_ENV.FIREBASE_PASSWORD_HASH_SALT_SEPARATOR,
    rounds: FIREBASE_ENV.FIREBASE_PASSWORD_HASH_ROUNDS,
    memCost: FIREBASE_ENV.FIREBASE_PASSWORD_HASH_MEM_COST,
  });
});
beforeEach(() => {
  Object.assign(state, { hash: OLD, changedMeanwhile: null, replaceError: null, bound: true, replaceCalls: 0, returned: 0, failures: 0, counted: 0 });
  Object.assign(process.env, FIREBASE_ENV);
  user.status = "active";
});

const login = (password = PASSWORD) => localLogin({ email: user.email, password });

test("古い形はログインの成功の後に今の形になり、次のログインでは書かない", async () => {
  assert.equal((await login()).session.token, "jwt");
  assert.match(state.hash, /^\$argon2id\$/);
  assert.equal(await verifyPassword(PASSWORD, state.hash), true);

  const upgraded = state.hash;
  assert.equal((await login()).session.token, "jwt");
  assert.equal(state.hash, upgraded);
  assert.equal(state.replaceCalls, 1);
});

test("Firebase から持ち込んだ形はログインの成功の後に今の形になり、パスワード違いは今までどおり数える", async () => {
  state.hash = imported;
  await assert.rejects(login("user2password"), (error: { code?: string }) => error.code === "wrong_password");
  assert.deepEqual([state.counted, state.failures, state.returned], [1, 1, 0]);
  assert.equal(state.hash, imported);

  assert.equal((await login(FIREBASE_PASSWORD)).session.token, "jwt");
  assert.match(state.hash, /^\$argon2id\$/);
  assert.equal(await verifyPassword(FIREBASE_PASSWORD, state.hash), true);
});

test("Firebase の鍵が無い・違う: 試しを戻し、失敗を数えず、応答は一般の障害の文だけ", async (t) => {
  t.mock.method(console, "error", () => {});
  const { createRouteFactories } = await import("@/lib/routeFactory");
  const reported: unknown[] = [];
  const unused = () => assert.fail("not used");
  const { createApiRoute } = createRouteFactories({
    rateLimit: { checkRateLimit: unused },
    user: { resolveUser: async () => null, resolveTokenSession: async () => null, evaluateAccess: unused, availableStatuses: ["active"] },
    device: { authenticateRequestDevice: unused, syncPairedDeviceCookie: unused, checkPairedDeviceRateLimit: unused, pairedDeviceErrorResponse: unused },
    domains: {},
    serverError: { onServerError: async (error: unknown) => void reported.push(error) },
  } as unknown as Parameters<typeof createRouteFactories>[0]);
  const post = createApiRoute({ operation: "POST /api/x", operationType: "write", access: "public" }, () => login(FIREBASE_PASSWORD) as never);

  const mistakes = [
    { FIREBASE_PASSWORD_HASH_SIGNER_KEY: "" },
    { FIREBASE_PASSWORD_HASH_SIGNER_KEY: Buffer.alloc(64, 7).toString("base64") },
  ];
  for (const [index, mistake] of mistakes.entries()) {
    state.hash = imported;
    Object.assign(process.env, FIREBASE_ENV, mistake);
    const response = await post(new NextRequest("http://localhost/api/x", { method: "POST" }), { params: Promise.resolve({}) });
    assert.equal(response.status, 500);
    assert.deepEqual(await response.json(), { message: "サーバーでエラーが発生しました" });
    assert.match(String(reported[index]), /^FirebaseScryptKeysError: .*FIREBASE_PASSWORD_HASH_SIGNER_KEY/);
    assert.deepEqual([state.returned, state.counted, state.failures, state.replaceCalls], [index + 1, 0, 0, 0]);
  }
});

test("照合の後に変わったハッシュはそのまま残り、ログインは通る", async () => {
  state.changedMeanwhile = "changed-by-someone";
  assert.equal((await login()).session.token, "jwt");
  assert.equal(state.hash, "changed-by-someone");
});

test("書き換えに失敗してもログインは通り、記録はエラーの名前だけ", async (t) => {
  state.replaceError = new TypeError(`update failed: ${OLD} ${user.email}`);
  const warn = t.mock.method(console, "warn", () => {});
  assert.equal((await login()).session.token, "jwt");
  assert.equal(state.hash, OLD);
  assert.equal(warn.mock.callCount(), 1);
  const line = warn.mock.calls[0].arguments.map(String).join(" ");
  assert.match(line, /TypeError/);
  assert.ok(!line.includes(OLD) && !line.includes(user.email));
});

test("断ったログイン(パスワード違い・退会者・login の許可なし)は書き換えない", async () => {
  await assert.rejects(login("pw-wrong-1234"));
  user.status = "withdrawn";
  await assert.rejects(login());
  user.status = "active";
  state.bound = false;
  await assert.rejects(login());
  assert.equal(state.replaceCalls, 0);
  assert.equal(state.hash, OLD);
});
