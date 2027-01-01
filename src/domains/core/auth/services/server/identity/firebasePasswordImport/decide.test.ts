// src/domains/core/auth/services/server/identity/firebasePasswordImport/decide.test.ts
// 持ち込みの判断の検査(DB・Firebase なし)
// 実行: pnpm test src/domains/core/auth/services/server/identity/firebasePasswordImport/decide.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import type { AccountOwnerRow } from "../../connections/store";
import { decideImport, isPasswordAccount, NOT_MOVED_REASONS, type FirebasePasswordAccount } from "./decide";

const account = (over: Partial<FirebasePasswordAccount> = {}): FirebasePasswordAccount => ({
  uid: "uid-1",
  email: "Hanako@Example.com ",
  disabled: false,
  passwordHash: "H1",
  passwordSalt: "S1",
  providerData: [{ providerId: "password" }],
  ...over,
});
const owner = (over: Partial<AccountOwnerRow> = {}): AccountOwnerRow => ({
  subject: "uid-1",
  userId: "user-1",
  role: "user",
  status: "active",
  email: "hanako@example.com",
  deletedAt: null,
  own: null,
  ...over,
});
const brought = (hash: string): AccountOwnerRow["own"] => ({ identityId: "idn-1", hash, method: "firebase-scrypt" });
const makeHash = ({ salt, hash }: { salt: string; hash: string }) => (hash === "broken" ? null : `${salt}.${hash}`);
const decide = (a: FirebasePasswordAccount, owners: AccountOwnerRow[]) => decideImport(a, owners, makeHash);

test("移す: 一般の利用者(debugger も)。凍結中の人は分け、Firebase の無効は凍結中なら理由にしない", () => {
  for (const role of ["user", "debugger"]) {
    for (const status of ["active", "inactive"] as const) {
      assert.deepEqual(decide(account(), [owner({ role, status })]), { kind: "move", userId: "user-1", hash: "S1.H1", frozen: false });
    }
  }
  for (const status of ["suspended", "banned", "security_locked"] as const) {
    assert.deepEqual(decide(account({ disabled: true }), [owner({ status })]), { kind: "move", userId: "user-1", hash: "S1.H1", frozen: true });
  }
});

test("移さない理由を 1 つずつ。前に持ち込んだ資格が在れば brought", () => {
  const cases: Record<(typeof NOT_MOVED_REASONS)[number], [FirebasePasswordAccount, AccountOwnerRow[]]> = {
    sharedUid: [account(), [owner(), owner({ userId: "user-2" })]],
    notInDb: [account(), []],
    softDeleted: [account(), [owner({ deletedAt: new Date() })]],
    admin: [account(), [owner({ role: "admin" })]],
    withdrawn: [account(), [owner({ status: "withdrawn" })]],
    pending: [account(), [owner({ status: "pending" })]],
    ownPassword: [account(), [owner({ own: { identityId: "idn-1", hash: "own", method: "argon2id" } })]],
    disabledAtFirebase: [account({ disabled: true }), [owner()]],
    emailMismatch: [account({ email: "other@example.com" }), [owner()]],
    noReadableHash: [account({ passwordHash: undefined, passwordSalt: undefined }), [owner()]],
  };
  for (const reason of NOT_MOVED_REASONS) {
    const [a, owners] = cases[reason];
    const userIds = owners.map(({ userId }) => userId);
    assert.deepEqual(decide(a, owners), { kind: "notMoved", reason, brought: false, userIds }, reason);
    if (reason === "notInDb" || reason === "ownPassword") continue;
    assert.deepEqual(decide(a, owners.map((row) => ({ ...row, own: brought("S1.H1") }))), { kind: "notMoved", reason, brought: true, userIds }, reason);
  }
  // メールがどちらかに無い・塩だけ読めない・崩れたハッシュ
  assert.equal((decide(account(), [owner({ email: null })]) as { reason: string }).reason, "emailMismatch");
  assert.equal((decide(account({ email: undefined }), [owner({ email: null })]) as { reason: string }).reason, "emailMismatch");
  assert.equal((decide(account({ passwordSalt: undefined }), [owner()]) as { reason: string }).reason, "noReadableHash");
  assert.equal((decide(account({ passwordHash: "broken" }), [owner()]) as { reason: string }).reason, "noReadableHash");
});

test("前に持ち込んだままの資格: 同じなら何もしない、違えば読んだ値つきで替える。鍵が無ければ比べない", () => {
  assert.deepEqual(decide(account(), [owner({ own: brought("S1.H1") })]), { kind: "unchanged" });
  assert.deepEqual(decide(account(), [owner({ own: brought("S0.H0") })]), { kind: "refresh", identityId: "idn-1", readHash: "S0.H0", hash: "S1.H1" });
  assert.deepEqual(decideImport(account(), [owner({ own: brought("S0.H0") })], null), { kind: "unchecked" });
  assert.equal(decideImport(account(), [owner()], null).kind, "move");
});

test("パスワードのアカウント: 提供元 password かハッシュが在る物", () => {
  assert.equal(isPasswordAccount(account({ passwordHash: undefined })), true);
  assert.equal(isPasswordAccount(account({ providerData: [] })), true);
  assert.equal(isPasswordAccount(account({ passwordHash: undefined, providerData: [{ providerId: "phone" }] })), false);
});
