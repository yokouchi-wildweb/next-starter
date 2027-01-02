// src/domains/core/auth/services/server/localLogin.lockout.test.ts
//
// 自前のログインのロックと、失敗の回数の制限・知らせの呼び方の検査(DB・Firebase なし。決まり ./lockout は本物、資格の行・制限・送り箱は偽物)。
// - ロック中: 照らさず、書かず、期限も延びない / security_locked は一般の利用者も断る
// - 正しいパスワードで数が 0 に戻る / 照らす計算が投げたら取った 1 回を戻す
// - 永久のロックは移せた時だけ知らせを送る
// - 回数の制限: 数えるのは失敗だけ、断られたら利用者を読まない、合ったらメールの数を消す
// - 一時のロックの知らせ: 一般の利用者に、続くロックの最初の 1 回だけ。頼めなくても答えは同じ
// 実行: pnpm test src/domains/core/auth/services/server/localLogin.lockout.test.ts
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

import type { PasswordLockState } from "./connections/store";

const user = { id: "u-1", role: "user", status: "active", email: "a@example.test" };
const row = { hash: "hash", failed_login_count: 0, locked_until: null as Date | null, last_failed_login_at: null as Date | null };
const seen = { verified: 0, writes: 0, locks: [] as unknown[], mails: 0, returned: 0, lookups: 0, counted: 0, cleared: [] as string[], audits: [] as string[], jobs: [] as Array<{ kind: string; payload: { userId: string } }> };
let verify: () => boolean = () => true;
let moves = true;
let found = true;
let limited = false;
let enqueueFails = false;
/** 以前の土台の人(formerAccount の偽物の答え) */
let former: { id: string; role: string } | null = null;
let noCredential = false;

const write = (next: PasswordLockState) => {
  seen.writes += 1;
  Object.assign(row, { failed_login_count: next.failedLoginCount, locked_until: next.lockedUntil, last_failed_login_at: next.lastFailedLoginAt });
};

mock.module("@/lib/firebase/server", { namedExports: { isFirebaseServerConfigured: () => false, getServerAuth: () => assert.fail() } });
mock.module("./createFirebaseToken", { namedExports: { customTokenAccountsExist: () => false } });
mock.module("./identity/findLocalUserByEmail", { namedExports: { findLocalUserByEmail: async () => { seen.lookups += 1; return found ? { user } : null; } } });
mock.module("./emailPassword", { namedExports: { emailPasswordOpenFor: (role: string) => role !== "closed" } });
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
  namedExports: { localCredentialOf: async () => ({ identity: { id: "idn-1", subject: "loc-1" }, credential: noCredential ? null : { ...row } }) },
});
mock.module("./identity/formerAccount", { namedExports: { findFormerUserByEmail: async () => former } });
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
mock.module("./loginLimit", {
  namedExports: {
    assertLoginNotLimited: async () => {
      if (limited) throw Object.assign(new Error("limited"), { status: 429, code: "login_limited" });
    },
    countLoginFailure: async () => void (seen.counted += 1),
    clearLoginFailures: async (email: string) => void seen.cleared.push(email),
  },
});
mock.module("@/lib/drizzle", { namedExports: { db: { transaction: async (fn: (tx: unknown) => unknown) => fn({}) } } });
mock.module("@/domains/core/user/services/server/finders/findUserById", { namedExports: { findUserById: async () => user } });
mock.module("./outboxScope", {
  namedExports: {
    enqueueInTxIfOpen: async (_tx: unknown, job: (typeof seen.jobs)[number]) => {
      if (enqueueFails) throw new Error("outbox down");
      seen.jobs.push(job);
      return { id: "job-1", duplicate: false };
    },
  },
});
mock.module("./loginAudit", { namedExports: { recordLoginFailure: async (input: { user: { id: string } | null; reason: string }) => void seen.audits.push(`${input.user?.id ?? "-"}:${input.reason}`) } });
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
  Object.assign(seen, { verified: 0, writes: 0, locks: [], mails: 0, returned: 0, lookups: 0, counted: 0, cleared: [], audits: [], jobs: [] });
  former = null;
  noCredential = false;
  found = true;
  limited = false;
  enqueueFails = false;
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

test("回数の制限: 数えるのは、アカウントなし・使えないロール・仮登録・パスワード違い(ロックになった 1 回も)", async () => {
  verify = () => false;
  for (let i = 0; i < 5; i++) await refusal();
  assert.equal(seen.counted, 5);

  Object.assign(row, { failed_login_count: 0, locked_until: null });
  verify = () => true;
  found = false;
  assert.equal((await refusal()).code, "account_not_found");
  found = true;
  user.role = "closed";
  await refusal();
  Object.assign(user, { role: "user", status: "pending" });
  await refusal();
  assert.deepEqual([seen.counted, seen.cleared], [8, []]);
});

test("回数の制限: 成功・ロックの断り・退会者の正しいパスワード・形の誤りは数えない。合ったらメールの数を消す", async () => {
  await login();
  user.status = "withdrawn";
  await refusal();
  assert.deepEqual(seen.cleared, [user.email, user.email]);

  user.status = "active";
  Object.assign(row, { failed_login_count: 5, locked_until: new Date(Date.now() + 60_000), last_failed_login_at: new Date() });
  await refusal();
  user.status = "security_locked";
  await refusal();
  await assert.rejects(localLogin({ email: "broken", password: "pw" }));
  assert.deepEqual([seen.counted, seen.cleared.length], [0, 2]);
});

test("回数の制限に届いていれば、利用者を読まず、数えずに断る", async () => {
  limited = true;
  assert.equal((await refusal()).code, "login_limited");
  assert.deepEqual([seen.lookups, seen.verified, seen.writes, seen.counted], [0, 0, 0, 0]);
});

test("知らせ: 続くロックの最初の 1 回だけ。数が 0 に戻った後のロックでもう 1 回", async () => {
  const failTimes = async (times: number) => {
    verify = () => false;
    for (let i = 0; i < times; i++) {
      row.locked_until = null;
      await refusal();
    }
  };
  await failTimes(4);
  assert.equal(seen.jobs.length, 0);
  await failTimes(6);
  assert.deepEqual(seen.jobs.map(({ kind, payload }) => [kind, payload.userId]), [["auth.notifyLoginLocked", "u-1"]]);

  row.locked_until = null;
  verify = () => true;
  await login();
  await failTimes(5);
  assert.equal(seen.jobs.length, 2);
});

test("知らせ: 管理者・知らないロール・退会者・メールの無い人には送らない", async () => {
  verify = () => false;
  const { email } = user;
  for (const who of [{ role: "admin" }, { role: "no-such-role" }, { status: "withdrawn" }, { email: "" }]) {
    Object.assign(user, { role: "user", status: "active", email }, who);
    Object.assign(row, { failed_login_count: 4, locked_until: null, last_failed_login_at: new Date() });
    const { code } = await localLogin({ email, password: "pw" }).catch((error: Refusal) => error) as Refusal;
    assert.equal(code, "account_locked");
  }
  user.email = email;
  assert.deepEqual([seen.jobs.length, seen.mails], [0, 0]);
});

test("知らせを頼めなくても、ログインの答えは同じ 403", async (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  enqueueFails = true;
  verify = () => false;
  Object.assign(row, { failed_login_count: 4, last_failed_login_at: new Date() });
  const { status, code, details } = await refusal();
  assert.deepEqual([status, code, details?.minutesLeft, warn.mock.callCount()], [403, "account_locked", 1, 1]);
});

test("以前の土台の人: wrong_password で断り、1 回数え、監査にその人と own_password_unset。照らさず、ロックにも触れない", async () => {
  former = { id: "u-former", role: "user" };
  found = false;
  const first = await refusal();
  assert.deepEqual([first.status, first.code], [401, "wrong_password"]);
  // 自前の身元だけが在って資格の無い人も同じ
  found = true;
  noCredential = true;
  assert.equal((await refusal()).code, "wrong_password");
  assert.deepEqual([seen.counted, seen.verified, seen.writes, seen.jobs.length], [2, 0, 0, 0]);
  assert.deepEqual(seen.audits, ["u-former:own_password_unset", "u-former:own_password_unset"]);
});

test("以前の土台の人でも、メール + パスワードを使えないロールなら、アカウントなしと同じ答えと監査", async () => {
  former = { id: "u-former", role: "closed" };
  found = false;
  assert.equal((await refusal()).code, "account_not_found");
  assert.deepEqual([seen.counted, seen.audits], [1, ["-:user_not_found"]]);
});
