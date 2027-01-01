// src/domains/core/auth/services/server/duplicates/findAccountsByEmail.test.ts
// 重複の確かめ(偽物の読み口、DB 不要): 当たり・手段・退会者・仮の行・論理削除の行だけのアドレス(リンクを送る時の答え)・Gmail の点違いの行の選び方
// 実行: pnpm test src/domains/core/auth/services/server/duplicates/findAccountsByEmail.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { createPasswordHolders } from "../reset/holder";
import { createFindAccountsByEmail, type DuplicateUserRow } from "./findAccountsByEmail";

const LINE = "https://access.line.me";
const GOOGLE = "https://accounts.google.com";
const FIREBASE = "https://securetoken.google.com/p";
const providers = [
  { name: "line", issuer: LINE, label: "LINE" },
  { name: "google", issuer: GOOGLE, label: "Google" },
];

/** 行の email の省略 = a@example.com(ぴったり同じ行) */
type Row = Omit<DuplicateUserRow, "email"> & { email?: string };
const rowOf = (row: Row): DuplicateUserRow => ({ email: "a@example.com", ...row });

function setup(data: { users: Row[]; passwords?: string[]; issuers?: Record<string, string[]> }) {
  const asked: string[] = [];
  const find = createFindAccountsByEmail({
    listUsers: async (email) => {
      asked.push(email);
      return data.users.map(rowOf);
    },
    isRegistered: (status) => ["active", "inactive", "suspended", "banned", "security_locked"].includes(status),
    hasPassword: async (id) => (data.passwords ?? []).includes(id),
    issuersOf: async (id) => data.issuers?.[id] ?? [],
  });
  return { find, asked };
}

test("当たり無し: none。メールは正規化して引く", async () => {
  const { find, asked } = setup({ users: [] });
  assert.deepEqual(await find(" A@Example.com ", { providers }), { registered: false, means: "none", providers: [], withdrawn: false, unavailable: false, userId: null, returning: null });
  assert.deepEqual(asked, ["a@example.com"]);
});

test("パスワードを持つ人: password", async () => {
  const { find } = setup({ users: [{ id: "u1", status: "active" }], passwords: ["u1"], issuers: { u1: ["local", LINE] } });
  assert.deepEqual(await find("a@example.com", { providers }), { registered: true, means: "password", providers: [], withdrawn: false, unavailable: false, userId: "u1", returning: null });
});

test("外部だけの人: 提供元の名前と表示名。項目の無い発行元(local・知らない発行元)は出さない", async () => {
  const { find } = setup({ users: [{ id: "u2", status: "suspended" }], issuers: { u2: ["local", LINE, "https://other.example"] } });
  const result = await find("a@example.com", { providers });
  assert.equal(result.means, "providers");
  assert.deepEqual(result.providers, [{ name: "line", label: "LINE" }]);
});

test("Google と Firebase の発行元を持つ人: Google だけを出す", async () => {
  const { find } = setup({ users: [{ id: "u2", status: "active" }], issuers: { u2: [FIREBASE, GOOGLE] } });
  const result = await find("a@example.com", { providers });
  assert.deepEqual([result.means, result.providers], ["providers", [{ name: "google", label: "Google" }]]);
});

test("項目の無い発行元だけの人(Firebase だけ・知らない発行元だけ): registered で means none", async () => {
  for (const issuer of [FIREBASE, "https://other.example"]) {
    const { find } = setup({ users: [{ id: "u2", status: "active" }], issuers: { u2: [issuer] } });
    const result = await find("a@example.com", { providers });
    assert.deepEqual([result.registered, result.means, result.providers], [true, "none", []], issuer);
  }
});

test("退会済みだけ: 当たりにせず withdrawn。登録の途中(pending)は当たりにせず戻す行", async () => {
  const left = new Date("2026-12-01T00:00:00Z");
  const withdrawn = setup({ users: [{ id: "u3", status: "withdrawn", sessionsInvalidatedAt: left }] });
  assert.deepEqual(await withdrawn.find("a@example.com", { providers }), { registered: false, means: "none", providers: [], withdrawn: true, unavailable: false, userId: "u3", returning: { userId: "u3", status: "withdrawn", sessionsInvalidatedAt: left } });
  const pending = setup({ users: [{ id: "u4", status: "pending" }] });
  const pendingResult = await pending.find("a@example.com", { providers });
  assert.equal(pendingResult.registered, false);
  assert.deepEqual(pendingResult.returning, { userId: "u4", status: "pending", sessionsInvalidatedAt: null });
});

test("手段の無い登録済み(デモなど): registered で means none", async () => {
  const { find } = setup({ users: [{ id: "u5", status: "active" }] });
  assert.deepEqual(await find("a@example.com", { providers }), { registered: true, means: "none", providers: [], withdrawn: false, unavailable: false, userId: "u5", returning: null });
});

test("論理削除の行(管理者の削除)だけが持つ: unavailable(D122: 呼び手が 403 email_unavailable で断る)・手段を読まない・戻す行にしない", async () => {
  const deletedAt = new Date("2026-12-01T00:00:00Z");
  for (const status of ["active", "withdrawn", "pending"]) {
    const { find } = setup({ users: [{ id: "u6", status, deletedAt }], passwords: ["u6"], issuers: { u6: [LINE] } });
    assert.deepEqual(
      await find("a@example.com", { providers }),
      { registered: false, means: "none", providers: [], withdrawn: false, unavailable: true, userId: "u6", returning: null },
      status,
    );
  }
});

test("生きている行が在れば論理削除の行より先にそちらで答える", async () => {
  const deletedAt = new Date("2026-12-01T00:00:00Z");
  const { find } = setup({ users: [{ id: "u7", status: "active", deletedAt }, { id: "u8", status: "withdrawn" }] });
  const result = await find("a@example.com", { providers });
  assert.equal(result.registered, false);
  assert.deepEqual(result.returning, { userId: "u8", status: "withdrawn", sessionsInvalidatedAt: null });
});

test("空のメールは引かない", async () => {
  const { find, asked } = setup({ users: [{ id: "u1", status: "active" }] });
  assert.equal((await find("  ", { providers })).registered, false);
  assert.deepEqual(asked, []);
});

test("以前の土台の人: 本物のパスワードを持つ人の判断を通して password(パスワードでログイン)。提供元の並びにしない", async () => {
  const { holderOfUser } = createPasswordHolders({
    listUsers: async () => [],
    isRegistered: () => true,
    localCredentialOf: async () => null,
    passwordAccountOf: async () => null,
    formerAccountOf: async (id) => (id === "u-former" ? { issuer: FIREBASE, subject: "f1" } : null),
  });
  const find = createFindAccountsByEmail({
    listUsers: async () => [rowOf({ id: "u-former", status: "active" })],
    isRegistered: () => true,
    hasPassword: async (id, tx) => Boolean(await holderOfUser(id, tx)),
    issuersOf: async () => [FIREBASE, GOOGLE],
  });
  const result = await find("a@example.com", { providers });
  assert.deepEqual([result.registered, result.means, result.providers], [true, "password", []]);
});

const TYPED = "a.bc@gmail.com";
const OTHER = "abc@gmail.com";
const deletedAt = new Date("2026-12-01T00:00:00Z");

test("Gmail の点違い: 本登録済みの行が当たり。退会者は戻す行、論理削除の行だけなら unavailable", async () => {
  const active = await setup({ users: [{ id: "v1", status: "active", email: OTHER }], passwords: ["v1"] }).find(TYPED, { providers });
  assert.deepEqual([active.registered, active.means, active.userId], [true, "password", "v1"]);
  const left = await setup({ users: [{ id: "v2", status: "withdrawn", email: OTHER }] }).find(TYPED, { providers });
  assert.deepEqual([left.registered, left.withdrawn, left.returning?.userId], [false, true, "v2"]);
  const deleted = await setup({ users: [{ id: "v3", status: "active", email: OTHER, deletedAt }] }).find(TYPED, { providers });
  assert.deepEqual([deleted.registered, deleted.unavailable, deleted.userId], [false, true, "v3"]);
});

test("Gmail の点違い: どちらも本登録済みなら、並びによらずぴったり同じ行が先", async () => {
  const { find } = setup({ users: [{ id: "v4", status: "active", email: OTHER }, { id: "x4", status: "active", email: TYPED }] });
  assert.equal((await find(TYPED, { providers })).userId, "x4");
});

test("Gmail の点違い: ぴったり同じ行が退会・論理削除・仮でも、点違いが本登録済みなら当たり(1 つの箱に 2 つ目を作らない)", async () => {
  for (const exact of [{ status: "withdrawn" }, { status: "active", deletedAt }, { status: "pending" }]) {
    const { find } = setup({ users: [{ id: "x5", email: TYPED, ...exact }, { id: "v5", status: "suspended", email: OTHER }] });
    const result = await find(TYPED, { providers });
    assert.deepEqual([result.registered, result.userId, result.returning], [true, "v5", null], exact.status);
  }
});

test("Gmail の点違い: 本登録済みが居なければ、ぴったり同じ行だけで決める(点違いの退会者を戻して一意にぶつけない)", async () => {
  const deleted = setup({ users: [{ id: "x6", status: "active", email: TYPED, deletedAt }, { id: "v6", status: "withdrawn", email: OTHER }] });
  const refused = await deleted.find(TYPED, { providers });
  assert.deepEqual([refused.unavailable, refused.userId, refused.returning], [true, "x6", null]);
  const pending = setup({ users: [{ id: "v7", status: "withdrawn", email: OTHER }, { id: "x7", status: "pending", email: TYPED }] });
  assert.equal((await pending.find(TYPED, { providers })).returning?.userId, "x7");
});
