// src/domains/core/auth/services/server/duplicates/findAccountsByEmail.test.ts
// 重複の確かめ(偽物の読み口、DB 不要): 当たり・手段・退会者・仮の行・論理削除の行だけのアドレス(リンクを送る時の答え)
// 実行: pnpm test src/domains/core/auth/services/server/duplicates/findAccountsByEmail.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { createPasswordHolders } from "../reset/holder";
import { createFindAccountsByEmail, type DuplicateUserRow } from "./findAccountsByEmail";

const LINE = "https://access.line.me";
const GOOGLE = "https://accounts.google.com";
const providers = [
  { name: "line", issuer: LINE, label: "LINE" },
  { name: "google", issuer: GOOGLE, label: "Google" },
];

function setup(data: { users: DuplicateUserRow[]; passwords?: string[]; issuers?: Record<string, string[]> }) {
  const asked: string[] = [];
  const find = createFindAccountsByEmail({
    listUsers: async (email) => {
      asked.push(email);
      return data.users;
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

test("外部だけの人: 提供元の名前と表示名(local は除く、項目の無い発行元は字面)", async () => {
  const { find } = setup({ users: [{ id: "u2", status: "suspended" }], issuers: { u2: ["local", LINE, "https://other.example"] } });
  const result = await find("a@example.com", { providers });
  assert.equal(result.means, "providers");
  assert.deepEqual(result.providers, [
    { name: "line", label: "LINE" },
    { name: "https://other.example", label: "https://other.example" },
  ]);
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

test("以前の土台の人: 本物のパスワードを持つ人の判断を通して password(ログイン・再設定へ)。提供元の並びにしない", async () => {
  const FIREBASE = "https://securetoken.google.com/p";
  const { holderOfUser } = createPasswordHolders({
    listUsers: async () => [],
    isRegistered: () => true,
    localCredentialOf: async () => null,
    passwordAccountOf: async () => null,
    formerAccountOf: async (id) => (id === "u-former" ? { issuer: FIREBASE, subject: "f1" } : null),
  });
  const find = createFindAccountsByEmail({
    listUsers: async () => [{ id: "u-former", status: "active" }],
    isRegistered: () => true,
    hasPassword: async (id, tx) => Boolean(await holderOfUser(id, tx)),
    issuersOf: async () => [FIREBASE, GOOGLE],
  });
  const result = await find("a@example.com", { providers });
  assert.deepEqual([result.registered, result.means, result.providers], [true, "password", []]);
});
