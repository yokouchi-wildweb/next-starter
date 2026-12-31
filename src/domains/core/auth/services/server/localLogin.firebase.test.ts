// src/domains/core/auth/services/server/localLogin.firebase.test.ts
//
// 管理者のローカルログイン(localLogin)は Firebase なしで完了する検査(DB・Firebase なし)。
// - Firebase のサーバー側が未設定: カスタムトークンを作らず firebaseCustomToken: null、セッションは出る
// - 設定済み: 今まで通りカスタムトークンを作る(uid = セッションの userId、claims { admin: true })
// - 退会者: 403 account_unavailable(券もセッションも出さない、D124)
// - 一般の利用者: 口 auth が firebase なら自前のパスワードでは入れない 403、local なら管理者と同じに入れる(./emailPassword.ts の ownPasswordOpenFor。区分の表は emailPassword.test.ts)
//   選択表の値に依らないよう、口の状態 authBackendStatus.selected を検査の間だけ書き換える
// 実行: pnpm test src/domains/core/auth/services/server/localLogin.firebase.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

let firebaseConfigured = false;
const customTokenCalls: Array<{ uid: string; claims: unknown }> = [];
mock.module("@/lib/firebase/server", {
  namedExports: {
    isFirebaseServerConfigured: () => firebaseConfigured,
    getServerAuth: () => {
      if (!firebaseConfigured) throw new Error("FirebaseNotConfiguredError(server)");
      return {
        createCustomToken: async (uid: string, claims: unknown) => {
          customTokenCalls.push({ uid, claims });
          return `custom-${uid}`;
        },
      };
    },
  },
});

const admin = {
  id: "u-admin",
  role: "admin",
  status: "active",
  email: "a@example.test",
};
/** 自前の身元の subject */
const LOCAL_SUBJECT = "loc-admin";
// メールで引く(credentialStore の findLocalUserByEmail が同じメールの行から自前の身元を持つ行を選ぶ)
mock.module("@/domains/core/user/services/server/finders/listActiveByEmail", {
  namedExports: { listActiveByEmail: async () => [admin] },
});
mock.module("@/domains/core/user/services/server/userService", {
  namedExports: {
    userService: {
      // 確かめた身元を結ぶ bindVerifiedIdentity の引き(身元の表の user_id → 行)
      findIdentityUser: async () => admin,
      updateLastAuthenticated: async () => {},
    },
  },
});
// 身元の表は偽物(身元の行が在れば login の許可も在る)
mock.module("./connections/store", {
  namedExports: {
    LOGIN_USE: "login",
    findIdentity: async () => (true ? { id: "idn-1", user_id: "u1" } : null),
    findGrant: async () => ({ id: "g-1" }),
    findIdentityOfUser: async () => (true ? { id: "idn-1", subject: LOCAL_SUBJECT } : null),
    // 自前の資格(ハッシュ・ロックの状態)は資格の行から
    findPasswordCredential: async () => ({ hash: "hash", failed_login_count: 0, locked_until: null, last_failed_login_at: null }),
    takePasswordAttempt: async (_id: string, decide: (state: unknown, now: Date) => { decision: unknown }) => ({
      credential: { hash: "hash", failed_login_count: 0, locked_until: null, last_failed_login_at: null },
      decision: decide({ failedLoginCount: 0, lockedUntil: null, lastFailedLoginAt: null }, new Date()).decision,
    }),
    returnPasswordAttempt: async () => {},
    writePasswordLockState: async () => {},
    replacePasswordHash: async () => true,
    linkIdentity: async () => ({ id: "idn-1" }),
    ensureLoginGrant: async () => {},
  },
});
mock.module("./identity/linkLoginIdentity", {
  namedExports: { linkLoginIdentity: async () => ({}), linkLoginIdentityNow: async () => ({}), linkAccountIdentity: async () => null },
});
mock.module("@/lib/passwordHash/server", { namedExports: { verifyPassword: async () => true, needsRehash: () => false, hashPassword: async () => "new-hash" } });
mock.module("@/domains/core/auditLog/services/server", { namedExports: { auditLogger: { record: async () => {} } } });
mock.module("@/domains/core/messaging/services/server", { namedExports: { messagingService: { sendMessage: async () => ({ deliveries: [] }) } } });
mock.module("./loginLimit", { namedExports: { assertLoginNotLimited: async () => {}, countLoginFailure: async () => {}, clearLoginFailures: async () => {} } });
mock.module("./lockout/notice", { namedExports: { noticeTime: () => "", notifyFirstShortLock: async () => {} } });
mock.module("./loginAudit", { namedExports: { recordLoginFailure: async () => {} } });
mock.module("./session/establishSession", {
  namedExports: {
    issueBoundSessionToken: async ({ user }: { user: { id: string } }) => ({
      sessionUser: { userId: user.id },
      token: "jwt",
      expiresAt: new Date("2030-01-01T00:00:00Z"),
      maxAge: 1000,
    }),
  },
});
mock.module("@/lib/jwt", { namedExports: { SESSION_DEFAULT_MAX_AGE_SECONDS: 1000 } });

let localLogin: typeof import("./localLogin").localLogin;
let backend: { selected: string | null };
before(async () => {
  ({ localLogin } = await import("./localLogin"));
  backend = (await import("@/lib/authBackend/server")).authBackendStatus as { selected: string | null };
});

/** 口 auth の選んだ実装を差し替え、一般の利用者として fn を回す */
async function asGeneralUser(selected: "firebase" | "local", fn: () => Promise<void>): Promise<void> {
  const original = backend.selected;
  backend.selected = selected;
  admin.role = "user";
  try {
    await fn();
  } finally {
    backend.selected = original;
    admin.role = "admin";
  }
}
beforeEach(() => {
  customTokenCalls.length = 0;
});

test("Firebase のサーバー側が未設定: カスタムトークンを作らず null を返し、セッションは出る", async () => {
  firebaseConfigured = false;
  const result = await localLogin({ email: "a@example.test", password: "pw" });
  assert.equal(result.firebaseCustomToken, null);
  assert.equal(result.session.token, "jwt");
  assert.equal(result.user.userId, "u-admin");
  assert.deepEqual(customTokenCalls, []);
});

test("Firebase 設定済み: 今まで通りカスタムトークンを作る(uid = userId、claims { admin: true })", async () => {
  firebaseConfigured = true;
  const result = await localLogin({ email: "a@example.test", password: "pw" });
  assert.equal(result.firebaseCustomToken, "custom-u-admin");
  assert.deepEqual(customTokenCalls, [{ uid: "u-admin", claims: { admin: true } }]);
});

test("退会者のログインは 403 account_unavailable『このアカウントは利用できません』、セッション・カスタムトークンを出さない(D124)", async () => {
  firebaseConfigured = true;
  admin.status = "withdrawn";
  try {
    await assert.rejects(
      localLogin({ email: "a@example.test", password: "pw" }),
      (error: unknown) =>
        error instanceof Error &&
        (error as { status?: number }).status === 403 &&
        (error as { code?: string }).code === "account_unavailable" &&
        error.message === "このアカウントは利用できません",
    );
    assert.deepEqual(customTokenCalls, []);
  } finally {
    admin.status = "active";
  }
});

test("一般の利用者: 口 auth が firebase なら自前のパスワードのログインは 403『このアカウントではログインできません』、セッションを出さない", async () => {
  firebaseConfigured = true;
  await asGeneralUser("firebase", async () => {
    await assert.rejects(
      localLogin({ email: "a@example.test", password: "pw" }),
      (error: unknown) => error instanceof Error && (error as { status?: number }).status === 403 && error.message === "このアカウントではログインできません",
    );
    assert.deepEqual(customTokenCalls, []);
  });
});

test("一般の利用者: 口 auth が local なら自前のパスワードで入れ、カスタムトークンは claims { admin: false }", async () => {
  firebaseConfigured = true;
  await asGeneralUser("local", async () => {
    const result = await localLogin({ email: "a@example.test", password: "pw" });
    assert.equal(result.session.token, "jwt");
    assert.equal(result.firebaseCustomToken, "custom-u-admin");
    assert.deepEqual(customTokenCalls, [{ uid: "u-admin", claims: { admin: false } }]);
  });
});
