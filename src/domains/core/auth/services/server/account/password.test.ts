// src/domains/core/auth/services/server/account/password.test.ts
// 本人のパスワード(偽物の依存、DB 不要): 足す = 持つ人 409・メール無し 400・足して loginAdded / 変える = 今のパスワードが合う時だけ、
// 通れば設定 → セッションの出し直し → passwordChanged / スイッチ userEmailPassword が切の一般の利用者はどちらも 403 email_password_closed
// 実行: pnpm test src/domains/core/auth/services/server/account/password.test.ts
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";

import { DomainError } from "@/lib/errors";

import type { PasswordHolder } from "../reset/holder";
import { createOwnPassword, type OwnPasswordDeps } from "./password";

const localHolder: PasswordHolder = { userId: "u1", kind: "local", identity: { issuer: "local", subject: "l-1" } };
const formerHolder: PasswordHolder = { userId: "u1", kind: "former", identity: { issuer: "https://securetoken.google.com/p", subject: "fb-1" } };

const state = {
  holder: null as PasswordHolder | null,
  email: "a@example.com" as string | null | undefined,
  localOk: true,
  open: true,
  calls: [] as string[],
};

beforeEach(() => {
  state.holder = null;
  state.email = "a@example.com";
  state.localOk = true;
  state.open = true;
  state.calls = [];
});

const deps: OwnPasswordDeps<string> = {
  holderOfUser: async () => state.holder,
  passwordOpenFor: async () => state.open,
  emailOf: async () => state.email,
  attachPassword: async ({ email, password }) => void state.calls.push(`attach:${email}:${password}`),
  verifyLocalPassword: async () => state.localOk,
  setPassword: async (_userId, password) => void state.calls.push(`set:${password}`),
  reissueSession: async ({ holder, cookies }) => void state.calls.push(`session:${holder.identity.subject}:${cookies}`),
  notifyLoginAdded: () => void state.calls.push("loginAdded"),
  notifyPasswordChanged: () => void state.calls.push("passwordChanged"),
};
const service = createOwnPassword<string>(deps);

const codeOf = (code: string) => (error: unknown) => error instanceof DomainError && error.code === code;

test("足す: 外部ログインだけの人に足して loginAdded", async () => {
  await service.setOwnPassword({ userId: "u1", password: "password123" });
  assert.deepEqual(state.calls, ["attach:a@example.com:password123", "loginAdded"]);
});

test("以前の土台の人: 足すのは通り、変えるのは 400 no_password", async () => {
  state.holder = formerHolder;
  await assert.rejects(service.changeOwnPassword({ userId: "u1", currentPassword: "old-pass-1", newPassword: "new-pass-123", cookies: "c" }), codeOf("no_password"));
  await service.setOwnPassword({ userId: "u1", password: "password123" });
  assert.deepEqual(state.calls, ["attach:a@example.com:password123", "loginAdded"]);
});

test("足す: 持つ人 409 password_exists・メールが無い 400 email_required・決まりに合わない 400", async () => {
  state.holder = localHolder;
  await assert.rejects(service.setOwnPassword({ userId: "u1", password: "password123" }), codeOf("password_exists"));
  state.holder = null;
  state.email = null;
  await assert.rejects(service.setOwnPassword({ userId: "u1", password: "password123" }), codeOf("email_required"));
  state.email = "a@example.com";
  await assert.rejects(service.setOwnPassword({ userId: "u1", password: "short" }), (error: unknown) => error instanceof DomainError && error.status === 400);
  assert.deepEqual(state.calls, []);
});

test("変える: 今のパスワードが無い・違えば 400 wrong_password、合えば設定 → セッション → 知らせ", async () => {
  state.holder = localHolder;
  state.localOk = false;
  await assert.rejects(service.changeOwnPassword({ userId: "u1", currentPassword: "old-pass-1", newPassword: "new-pass-123", cookies: "c" }), codeOf("wrong_password"));
  state.localOk = true;
  await assert.rejects(service.changeOwnPassword({ userId: "u1", newPassword: "new-pass-123", cookies: "c" }), codeOf("wrong_password"));
  await service.changeOwnPassword({ userId: "u1", currentPassword: "old-pass-1", newPassword: "new-pass-123", cookies: "c" });
  assert.deepEqual(state.calls, ["set:new-pass-123", "session:l-1:c", "passwordChanged"]);
});

test("変える: パスワードを持たない人は 400 no_password", async () => {
  await assert.rejects(service.changeOwnPassword({ userId: "u1", currentPassword: "x", newPassword: "new-pass-123", cookies: "c" }), codeOf("no_password"));
});

test("スイッチが切の一般の利用者: 足す・変えるとも 403 email_password_closed で何もしない", async () => {
  state.open = false;
  await assert.rejects(service.setOwnPassword({ userId: "u1", password: "password123" }), (error: unknown) => codeOf("email_password_closed")(error) && (error as DomainError).status === 403);
  state.holder = localHolder;
  await assert.rejects(service.changeOwnPassword({ userId: "u1", currentPassword: "old-pass-1", newPassword: "new-pass-123", cookies: "c" }), codeOf("email_password_closed"));
  assert.deepEqual(state.calls, []);
});
