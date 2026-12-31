// src/domains/core/auth/services/server/localLogin.lockout.test.ts
//
// 自前のログインのロックの検査(DB・Firebase なし。決まり ./lockout は本物、資格の行は偽物)。
// - ロック中: 照らさず、書かず、期限も延びない / security_locked は一般の利用者も断る
// - 正しいパスワードで数が 0 に戻る / 照らす計算が投げたら取った 1 回を戻す
// - 永久のロックは移せた時だけ知らせを送る
// 実行: pnpm test src/domains/core/auth/services/server/localLogin.lockout.test.ts
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

import type { PasswordLockState } from "./connections/store";

const user = { id: "u-1", role: "user", status: "active", email: "a@example.test" };
const row = { hash: "hash", failed_login_count: 0, locked_until: null as Date | null, last_failed_login_at: null as Date | null };
const seen = { verified: 0, writes: 0, locks: [] as unknown[], mails: 0, returned: 0 };
let verify: () => boolean = () => true;
let moves = true;

const write = (next: PasswordLockState) => {
  seen.writes += 1;
  Object.assign(row, { failed_login_count: next.failedLoginCount, locked_until: next.lockedUntil, last_failed_login_at: next.lastFailedLoginAt });
};

mock.module("@/lib/firebase/server", { namedExports: { isFirebaseServerConfigured: () => false, getServerAuth: () => assert.fail() } });
mock.module("./createFirebaseToken", { namedExports: { customTokenAccountsExist: () => false } });
mock.module("./credentialStore", { namedExports: { findLocalUserByEmail: async () => ({ user }) } });
mock.module("./emailPassword", { namedExports: { ownPasswordOpenFor: () => true } });
mock.module("@/domains/core/user/services/server/userService", {
  namedExports: {
    userService: {
      updateLastAuthenticated: async () => {},
      lockForSecurity: async (input: unknown) => {
        seen.locks.push(input);
        return moves;
      },
    },
  },
});
mock.module("./identity/identityReads", {
  namedExports: { localCredentialOf: async () => ({ identity: { id: "idn-1", subject: "loc-1" }, credential: { ...row } }) },
});
mock.module("./identity", { namedExports: { bindVerifiedIdentity: async () => ({ user }) } });
mock.module("./connections/store", {
  namedExports: {
    takePasswordAttempt: async (_id: string, decide: (state: PasswordLockState, now: Date) => { decision: unknown; next: PasswordLockState | null }) => {
      const credential = { ...row };
      const { decision, next } = decide({ failedLoginCount: row.failed_login_count, lockedUntil: row.locked_until, lastFailedLoginAt: row.last_failed_login_at }, new Date());
      if (next) write(next);
      return { credential, decision };
    },
    returnPasswordAttempt: async () => void (seen.returned += 1),
    writePasswordLockState: async (_id: string, next: PasswordLockState) => write(next),
    replacePasswordHash: async () => true,
  },
});
mock.module("@/lib/passwordHash/server", {
  namedExports: {
    verifyPassword: async () => {
      seen.verified += 1;
      return verify();
    },
    needsRehash: () => false,
    hashPassword: async () => "new-hash",
  },
});
mock.module("@/domains/core/auditLog/services/server", { namedExports: { auditLogger: { record: async () => {} } } });
mock.module("@/domains/core/messaging/services/server", {
  namedExports: {
    messagingService: {
      sendMessage: async () => {
        seen.mails += 1;
        return { deliveries: [] };
      },
    },
  },
});
mock.module("./loginAudit", { namedExports: { recordLoginFailure: async () => {} } });
mock.module("./session/establishSession", {
  namedExports: {
    issueBoundSessionToken: async () => ({ sessionUser: { userId: user.id }, token: "jwt", expiresAt: new Date("2030-01-01T00:00:00Z"), maxAge: 1000 }),
  },
});

let localLogin: typeof import("./localLogin").localLogin;
before(async () => {
  ({ localLogin } = await import("./localLogin"));
});
beforeEach(() => {
  Object.assign(user, { role: "user", status: "active" });
  Object.assign(row, { failed_login_count: 0, locked_until: null, last_failed_login_at: null });
  Object.assign(seen, { verified: 0, writes: 0, locks: [], mails: 0, returned: 0 });
  verify = () => true;
  moves = true;
});

const login = () => localLogin({ email: user.email, password: "pw" });
type Refusal = { status?: number; code?: string; details?: { permanent: boolean; minutesLeft: number | null } };
const refusal = async (): Promise<Refusal> => {
  try {
    await login();
  } catch (error) {
    return error as Refusal;
  }
  return assert.fail("ログインが通った");
};

test("一時のロック中: 正しいパスワードでも照らさず、書かず、残りの分を返す", async () => {
  const lockedUntil = new Date(Date.now() + 60 * 60_000);
  Object.assign(row, { failed_login_count: 9, locked_until: lockedUntil, last_failed_login_at: new Date() });
  const { status, code, details } = await refusal();
  assert.deepEqual([status, code, details?.permanent, details?.minutesLeft], [403, "account_locked", false, 60]);
  assert.deepEqual([seen.verified, seen.writes, row.locked_until, row.failed_login_count], [0, 0, lockedUntil, 9]);
});

test("security_locked の一般の利用者は照らさずに断る", async () => {
  user.status = "security_locked";
  const { code, details } = await refusal();
  assert.deepEqual([code, details?.permanent, seen.verified, seen.writes], ["account_locked", true, 0, 0]);
});

test("一般の利用者の 5 回目の誤りは 1 分のロック。明けた後の正しいパスワードで 0 に戻る", async () => {
  verify = () => false;
  for (let i = 0; i < 4; i++) assert.equal((await refusal()).code, "wrong_password");
  const { code, details } = await refusal();
  assert.deepEqual([code, details?.minutesLeft, row.failed_login_count], ["account_locked", 1, 5]);

  row.locked_until = new Date(Date.now() - 1);
  verify = () => true;
  assert.equal((await login()).session.token, "jwt");
  assert.deepEqual([row.failed_login_count, row.locked_until, row.last_failed_login_at], [0, null, null]);
});

test("一般の利用者は 100 回目の誤りでも security_locked に移さない", async () => {
  verify = () => false;
  Object.assign(row, { failed_login_count: 99, last_failed_login_at: new Date() });
  assert.equal((await refusal()).details?.permanent, false);
  assert.equal(seen.locks.length, 0);
});

test("管理者の 15 回目: 誤りなら移して知らせを 1 通、移せなければ知らせは無し、正しければ通る", async () => {
  user.role = "admin";
  const at14 = () => Object.assign(row, { failed_login_count: 14, locked_until: null, last_failed_login_at: new Date() });
  verify = () => false;
  at14();
  assert.equal((await refusal()).details?.permanent, true);
  assert.deepEqual(seen.locks, [{ userId: "u-1", fromStatus: "active", failedLoginCount: { before: 14, after: 15 } }]);
  assert.equal(seen.mails, 1);

  moves = false;
  at14();
  assert.equal((await refusal()).details?.permanent, false);
  assert.equal(seen.mails, 1);

  verify = () => true;
  at14();
  assert.equal((await login()).session.token, "jwt");
  assert.deepEqual([row.failed_login_count, seen.locks.length], [0, 2]);
});

test("照らす計算が投げたら取った 1 回を戻し、元のエラーのまま", async () => {
  verify = () => {
    throw new Error("argon2 failed");
  };
  await assert.rejects(login(), /argon2 failed/);
  assert.equal(seen.returned, 1);
});
