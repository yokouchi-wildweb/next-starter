// src/domains/core/auth/services/server/reset/reset.test.ts
// パスワードを持つ人とパスワードの再設定(偽物の依存、DB・メール・提供元は不要)。スイッチ userEmailPassword が切の一般の利用者は持たない人と同じ答え
// 実行: pnpm test src/domains/core/auth/services/server/reset/reset.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import type { ResponseCookies } from "next/dist/compiled/@edge-runtime/cookies";

import { DomainError } from "@/lib/errors";

import { createPasswordHolders } from "./holder";
import { AccountNotFoundError, createPasswordReset } from "./reset";

const users = [
  { id: "u-local", email: "local@example.com", status: "active" },
  { id: "u-fb", email: "fb@example.com", status: "active" },
  { id: "u-line", email: "line@example.com", status: "active" },
  { id: "u-gone", email: "gone@example.com", status: "withdrawn" },
  { id: "u-former", email: "former@example.com", status: "active" },
  // 同じメールに以前の土台の人(古い)と自前の資格の人
  { id: "u-former", email: "both@example.com", status: "active" },
  { id: "u-local", email: "both@example.com", status: "active" },
];

function setup() {
  const providerReads: string[] = [];
  const holders = createPasswordHolders({
    listUsers: async (email) => users.filter((u) => u.email === email),
    isRegistered: (status) => status === "active",
    localCredentialOf: async (userId) =>
      userId === "u-local" ? { identity: { issuer: "local", subject: "acc-local" }, credential: { hash: "h" } } : null,
    passwordAccountOf: async (userId) => {
      providerReads.push(userId);
      return userId === "u-fb" ? { issuer: "firebase", subject: "acc-fb" } : null;
    },
    formerAccountOf: async (userId) => (userId === "u-former" ? { issuer: "https://securetoken.google.com/p", subject: "old-fb" } : null),
  });
  const calls: string[] = [];
  const issued: unknown[] = [];
  let linkUser: string | null = "u-local";
  let destination: string | null = "/mypage";
  // メール + パスワードを使えない利用者(スイッチが切の一般の利用者。管理者は入れない)
  const closed = new Set<string>();
  const reset = createPasswordReset({
    passwordHolderOf: holders.passwordHolderOf,
    holderOfUser: holders.holderOfUser,
    passwordOpenFor: async (userId) => !closed.has(userId),
    issueLink: async (input) => {
      issued.push(input);
      return { expiresAt: new Date() };
    },
    consumeLink: async (token) => {
      if (token !== "ok") throw new DomainError("無効", { status: 400, code: "link_invalid" });
      calls.push("consume");
      return { kind: "reset", email: "local@example.com", userId: linkUser, context: { destination } };
    },
    setPassword: async (userId, password) => {
      calls.push(`set:${userId}:${password}`);
      // 以前の土台の人には自前の身元ができる。ほかの人は今の持ち方の身元のまま
      if (userId === "u-former") return { issuer: "local", subject: "new-own" };
      return userId === "u-fb" ? { issuer: "firebase", subject: "acc-fb" } : { issuer: "local", subject: "acc-local" };
    },
    bindVerifiedIdentity: async (verified) => {
      calls.push(`bind:${verified.issuer}:${verified.accountId}:${verified.method}`);
      return { bound: true };
    },
    establishSession: async () => {
      calls.push("session");
      return { requiresReactivation: false };
    },
    notifyChanged: (userId) => calls.push(`mail:${userId}`),
    recordFailure: async (reason) => {
      calls.push(`fail:${reason}`);
    },
  });
  return {
    holders,
    reset,
    calls,
    issued,
    providerReads,
    closed,
    setLink: (userId: string | null, dest: string | null) => {
      linkUser = userId;
      destination = dest;
    },
  };
}

const cookies = {} as ResponseCookies;

test("パスワードを持つ人: 自前の資格・選んだ実装のメールのアカウント。外部ログインだけ・退会者・未登録は持たない", async () => {
  const { holders, providerReads } = setup();
  assert.deepEqual(await holders.passwordHolderOf(" Local@Example.com "), {
    userId: "u-local",
    kind: "local",
    identity: { issuer: "local", subject: "acc-local" },
  });
  assert.equal(providerReads.length, 0, "自前の資格があれば提供元を読まない");
  assert.equal((await holders.passwordHolderOf("fb@example.com"))?.kind, "provider");
  assert.equal(await holders.passwordHolderOf("line@example.com"), null);
  assert.equal(await holders.passwordHolderOf("gone@example.com"), null);
  assert.equal(await holders.passwordHolderOf("none@example.com"), null);
});

test("以前の土台の人: 持ち方 former。同じメールに自前の資格の人が居れば、古さによらずそちら", async () => {
  const { holders } = setup();
  assert.deepEqual(await holders.passwordHolderOf("former@example.com"), {
    userId: "u-former",
    kind: "former",
    identity: { issuer: "https://securetoken.google.com/p", subject: "old-fb" },
  });
  assert.equal((await holders.passwordHolderOf("both@example.com"))?.userId, "u-local");
});

test("以前の土台の人: 忘れたでリンクが届き、再設定の後のセッションは新しい自前の身元", async () => {
  const { reset, issued, calls, setLink } = setup();
  await reset.requestPasswordReset({ email: "former@example.com" });
  assert.equal((issued[0] as { userId: string }).userId, "u-former");
  assert.equal(await reset.accountStatusOf("former@example.com"), "wrong_password");
  setLink("u-former", null);
  await reset.completePasswordReset({ body: { token: "ok", password: "newpassword" }, cookies });
  assert.deepEqual(calls, ["consume", "set:u-former:newpassword", "bind:local:new-own:pwd", "session", "mail:u-former"]);
});

test("忘れた: 持つ人にはリンク(利用者と行き先を運ぶ)、持たない人は 404 account_not_found", async () => {
  const { reset, issued, calls } = setup();
  await reset.requestPasswordReset({ email: "fb@example.com", destination: "/shop?x=1" });
  assert.deepEqual(issued, [{ kind: "reset", email: "fb@example.com", userId: "u-fb", context: { destination: "/shop?x=1" } }]);
  await reset.requestPasswordReset({ email: "local@example.com", destination: "https://evil.example" });
  assert.deepEqual((issued[1] as { context: unknown }).context, { destination: null });
  await assert.rejects(
    reset.requestPasswordReset({ email: "line@example.com" }),
    (e: unknown) => e instanceof AccountNotFoundError && e.status === 404 && e.code === "account_not_found" && e.message === "このメールアドレスのアカウントはありません",
  );
  assert.deepEqual(calls, ["fail:user_not_found"]);
});

test("再設定: リンクを使い切り → 設定(失効)→ 1 関数 → セッション → メール、行き先を返す", async () => {
  const { reset, calls } = setup();
  const result = await reset.completePasswordReset({ body: { token: "ok", password: "newpassword" }, cookies });
  assert.deepEqual(result, { destination: "/mypage", requiresReactivation: false });
  assert.deepEqual(calls, ["consume", "set:u-local:newpassword", "bind:local:acc-local:pwd", "session", "mail:u-local"]);
});

test("再設定: 選んだ実装のアカウントの人はその身元でセッション", async () => {
  const { reset, calls, setLink } = setup();
  setLink("u-fb", null);
  const result = await reset.completePasswordReset({ body: { token: "ok", password: "newpassword" }, cookies });
  assert.equal(result.destination, null);
  assert.ok(calls.includes("bind:firebase:acc-fb:pwd"));
});

test("再設定: 短いパスワードはリンクを使わずに 400、無効のリンクは 400、持たなくなった人は 404 で設定しない", async () => {
  const { reset, calls, setLink } = setup();
  await assert.rejects(reset.completePasswordReset({ body: { token: "ok", password: "short" }, cookies }), (e: unknown) => e instanceof DomainError && e.status === 400);
  assert.equal(calls.includes("consume"), false);
  await assert.rejects(reset.completePasswordReset({ body: { token: "bad", password: "newpassword" }, cookies }), (e: unknown) => e instanceof DomainError && e.code === "link_invalid");
  setLink("u-line", "/x");
  await assert.rejects(reset.completePasswordReset({ body: { token: "ok", password: "newpassword" }, cookies }), (e: unknown) => e instanceof AccountNotFoundError);
  assert.equal(calls.some((c) => c.startsWith("set:")), false);
});

test("スイッチが切の一般の利用者: 忘れたは送らずに持たない人と同じ 404、再設定も 404 で設定しない。使える人(管理者)は通る", async () => {
  const { reset, issued, calls, closed, setLink } = setup();
  closed.add("u-fb");
  closed.add("u-local");
  await assert.rejects(reset.requestPasswordReset({ email: "fb@example.com" }), (e: unknown) => e instanceof AccountNotFoundError && e.code === "account_not_found");
  assert.deepEqual(issued, []);
  assert.deepEqual(calls, ["fail:user_not_found"]);
  await assert.rejects(reset.completePasswordReset({ body: { token: "ok", password: "newpassword" }, cookies }), (e: unknown) => e instanceof AccountNotFoundError);
  assert.equal(calls.some((c) => c.startsWith("set:")), false);
  closed.delete("u-local");
  setLink("u-local", null);
  await reset.completePasswordReset({ body: { token: "ok", password: "newpassword" }, cookies });
  assert.ok(calls.includes("set:u-local:newpassword"));
});

test("ログインを断られた理由: 持つ人は wrong_password、持たない人は account_not_found", async () => {
  const { reset } = setup();
  assert.equal(await reset.accountStatusOf("fb@example.com"), "wrong_password");
  assert.equal(await reset.accountStatusOf("line@example.com"), "account_not_found");
});
