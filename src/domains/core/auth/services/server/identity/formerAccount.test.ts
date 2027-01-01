// src/domains/core/auth/services/server/identity/formerAccount.test.ts
//
// 以前の土台の人の判断の検査(DB・提供元なし。許可の一覧と利用者の行は偽物)。
// 選択表の値に依らないよう、口の状態 authBackendStatus.selected を test の間だけ書き換える
// 実行: pnpm test src/domains/core/auth/services/server/identity/formerAccount.test.ts
import { after, before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

const FIREBASE = "https://securetoken.google.com/p";
type Grant = { use: string; issuer: string; subject: string; granted_at: Date };
const grant = (issuer: string, subject: string, use = "login", day = 1): Grant => ({ use, issuer, subject, granted_at: new Date(Date.UTC(2026, 0, day)) });

const state = { grants: {} as Record<string, Grant[]>, user: { status: "active", deletedAt: null as Date | null }, users: [] as string[], reads: 0 };

mock.module("../connections/store", {
  namedExports: {
    LOGIN_USE: "login",
    listGrantsOfUser: async (id: string) => {
      state.reads += 1;
      return state.grants[id] ?? [];
    },
  },
});
mock.module("@/domains/core/user/services/server/finders/findIdentityUser", { namedExports: { findIdentityUser: async (id: string) => ({ id, ...state.user }) } });
mock.module("@/domains/core/user/services/server/finders/listActiveByEmail", {
  namedExports: {
    listActiveByEmail: async () => {
      state.reads += 1;
      return state.users.map((id) => ({ id }));
    },
  },
});

let m: typeof import("./formerAccount");
let status: { selected: string | null };
let original: string | null;
before(async () => {
  m = await import("./formerAccount");
  status = (await import("@/lib/authBackend/server")).authBackendStatus as { selected: string | null };
  original = status.selected;
});
after(() => {
  status.selected = original;
});
beforeEach(() => {
  status.selected = "local";
  Object.assign(state, { grants: { u1: [grant(FIREBASE, "f1")] }, user: { status: "active", deletedAt: null }, users: ["u1"], reads: 0 });
});

test("自前を選んだ時: login の許可のある Firebase の身元(複数なら古い方)", async () => {
  assert.deepEqual(await m.formerAccountOf("u1"), { issuer: FIREBASE, subject: "f1" });
  state.grants.u1 = [grant(`${FIREBASE}2`, "newer", "login", 9), grant(FIREBASE, "older", "login", 2)];
  assert.equal((await m.formerAccountOf("u1"))?.subject, "older");
});

test("firebase を選んだ時: 何も読まずに null", async () => {
  status.selected = "firebase";
  assert.equal(await m.formerAccountOf("u1"), null);
  assert.equal(await m.findFormerUserByEmail("a@example.com"), null);
  assert.equal(state.reads, 0);
});

test("外部の提供元だけ・自前だけ・login の許可の無い Firebase の身元は null", async () => {
  for (const grants of [
    [grant("https://accounts.google.com", "g"), grant("https://access.line.me#provider=1", "l"), grant("https://x.com", "x")],
    [grant("local", "own")],
    [grant(FIREBASE, "f1", "notify")],
    [],
  ]) {
    state.grants.u1 = grants;
    assert.equal(await m.formerAccountOf("u1"), null);
  }
});

test("退会・仮登録・論理削除の人は null、ほかの本登録の状態は通る", async () => {
  for (const [userStatus, expected] of [["withdrawn", false], ["pending", false], ["inactive", true], ["suspended", true], ["banned", true], ["security_locked", true]] as const) {
    state.user = { status: userStatus, deletedAt: null };
    assert.equal((await m.formerAccountOf("u1")) !== null, expected, userStatus);
  }
  state.user = { status: "active", deletedAt: new Date() };
  assert.equal(await m.formerAccountOf("u1"), null);
});

test("論理削除済みの人の読み口: 状態によらず通り、削除されていない人・login の許可の無い人・firebase を選んだ時は null", async () => {
  assert.equal(await m.deletedFormerAccountOf("u1"), null);
  for (const userStatus of ["withdrawn", "active", "pending"]) {
    state.user = { status: userStatus, deletedAt: new Date() };
    assert.deepEqual(await m.deletedFormerAccountOf("u1"), { issuer: FIREBASE, subject: "f1" }, userStatus);
  }
  state.grants.u1 = [grant(FIREBASE, "f1", "notify"), grant("https://accounts.google.com", "g")];
  assert.equal(await m.deletedFormerAccountOf("u1"), null);
  state.grants.u1 = [grant(FIREBASE, "f1")];
  state.reads = 0;
  status.selected = "firebase";
  assert.equal(await m.deletedFormerAccountOf("u1"), null);
  assert.equal(state.reads, 0);
});

test("メールで引く: 以前の土台の人が居ればその人、居なければ null", async () => {
  state.users = ["u0", "u1"];
  assert.equal((await m.findFormerUserByEmail("a@example.com"))?.id, "u1");
  state.users = ["u0"];
  assert.equal(await m.findFormerUserByEmail("a@example.com"), null);
});

test("発行元の判断: 自前を選んだ時だけ、ほかの実装の発行元が以前の土台", async () => {
  const { isFormerBaseIssuer } = await import("./formerBase");
  assert.equal(isFormerBaseIssuer(FIREBASE), true);
  for (const issuer of ["local", "https://accounts.google.com", "https://access.line.me#provider=1", "https://x.com"]) assert.equal(isFormerBaseIssuer(issuer), false, issuer);
  status.selected = "firebase";
  assert.equal(isFormerBaseIssuer(FIREBASE), false);
});
