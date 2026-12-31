// src/domains/core/auth/services/server/account/password.test.ts
// 本人のパスワード(偽物の依存、DB 不要): 足す = 持つ人 409・メール無し 400・足して loginAdded / 変える = 自前は今のパスワード・提供元はトークン(パスワードで入った証明・同じアカウント・5 分以内)、
// 通れば設定 → セッションの出し直し → passwordChanged / スイッチ userEmailPassword が切の一般の利用者はどちらも 403 email_password_closed
// 実行: pnpm test src/domains/core/auth/services/server/account/password.test.ts
import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";

import { setAuthAdapterOverride, type AuthOperations } from "@/lib/authBackend/server";
import { DomainError } from "@/lib/errors";

import { passwordIdTokenOrNull } from "../passwordIdToken";
import type { PasswordHolder } from "../reset/holder";
import { createOwnPassword, type OwnPasswordDeps } from "./password";

const NOW = new Date("2026-12-03T10:00:00Z");
const nowSec = NOW.getTime() / 1000;
const providerHolder: PasswordHolder = { userId: "u1", kind: "provider", identity: { issuer: "https://securetoken.google.com/p", subject: "fb-1" } };
const localHolder: PasswordHolder = { userId: "u1", kind: "local", identity: { issuer: "local", subject: "l-1" } };

const formerHolder: PasswordHolder = { ...providerHolder, kind: "former" };

const state = {
  holder: null as PasswordHolder | null,
  email: "a@example.com" as string | null | undefined,
  localOk: true,
  token: null as { accountId: string; issuer: string; authTime: number | null } | null,
  open: true,
  calls: [] as string[],
};

beforeEach(() => {
  state.holder = null;
  state.email = "a@example.com";
  state.localOk = true;
  state.token = null;
  state.open = true;
  state.calls = [];
});

const deps: OwnPasswordDeps<string> = {
  holderOfUser: async () => state.holder,
  passwordOpenFor: async () => state.open,
  emailOf: async () => state.email,
  attachPassword: async ({ email, password }) => void state.calls.push(`attach:${email}:${password}`),
  verifyLocalPassword: async () => state.localOk,
  verifyIdToken: async () => state.token,
  setPassword: async (_userId, password) => void state.calls.push(`set:${password}`),
  reissueSession: async ({ holder, cookies }) => void state.calls.push(`session:${holder.identity.subject}:${cookies}`),
  notifyLoginAdded: () => void state.calls.push("loginAdded"),
  notifyPasswordChanged: () => void state.calls.push("passwordChanged"),
  now: () => NOW,
};
const service = createOwnPassword<string>(deps);

after(() => setAuthAdapterOverride(null));

const codeOf = (code: string) => (error: unknown) => error instanceof DomainError && error.code === code;

test("足す: 外部ログインだけの人に足して loginAdded", async () => {
  await service.setOwnPassword({ userId: "u1", password: "password123" });
  assert.deepEqual(state.calls, ["attach:a@example.com:password123", "loginAdded"]);
});

test("以前の土台の人: 足すのは通り、変えるのは 400 no_password(提供元のトークンも見ない)", async () => {
  state.holder = formerHolder;
  state.token = { accountId: "fb-1", issuer: providerHolder.identity.issuer, authTime: nowSec };
  await assert.rejects(service.changeOwnPassword({ userId: "u1", currentIdToken: "tok", newPassword: "new-pass-123", cookies: "c" }), codeOf("no_password"));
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

test("変える(自前): 今のパスワードが違えば 400 wrong_password、合えば設定 → セッション → 知らせ", async () => {
  state.holder = localHolder;
  state.localOk = false;
  await assert.rejects(service.changeOwnPassword({ userId: "u1", currentPassword: "old-pass-1", newPassword: "new-pass-123", cookies: "c" }), codeOf("wrong_password"));
  state.localOk = true;
  await service.changeOwnPassword({ userId: "u1", currentPassword: "old-pass-1", newPassword: "new-pass-123", cookies: "c" });
  assert.deepEqual(state.calls, ["set:new-pass-123", "session:l-1:c", "passwordChanged"]);
});

test("変える(提供元): トークンは同じアカウント・5 分以内だけ", async () => {
  state.holder = providerHolder;
  const input = { userId: "u1", currentIdToken: "tok", newPassword: "new-pass-123", cookies: "c" };
  await assert.rejects(service.changeOwnPassword(input), codeOf("wrong_password"));
  state.token = { accountId: "fb-2", issuer: providerHolder.identity.issuer, authTime: nowSec };
  await assert.rejects(service.changeOwnPassword(input), codeOf("wrong_password"));
  state.token = { accountId: "fb-1", issuer: providerHolder.identity.issuer, authTime: nowSec - 600 };
  await assert.rejects(service.changeOwnPassword(input), codeOf("wrong_password"));
  state.token = { accountId: "fb-1", issuer: providerHolder.identity.issuer, authTime: nowSec - 30 };
  await service.changeOwnPassword(input);
  assert.deepEqual(state.calls, ["set:new-pass-123", "session:fb-1:c", "passwordChanged"]);
});

test("変える(提供元): 同じアカウントの新しいトークンでも、手段が pwd でない・分からない物は 400 wrong_password で何もしない", async () => {
  // 本物の照らし方(../passwordIdToken.ts)を、口 auth の偽物の上で使う
  let method: string | null = null;
  setAuthAdapterOverride({
    isConfigured: () => ({ configured: true }),
    bind: () =>
      ({
        verifyCredential: async () => ({ accountId: "fb-1", email: null, authTime: nowSec - 30, issuer: providerHolder.identity.issuer, method }),
      }) as unknown as AuthOperations,
  });
  const real = createOwnPassword<string>({ ...deps, verifyIdToken: passwordIdTokenOrNull });
  state.holder = providerHolder;
  const input = { userId: "u1", currentIdToken: "tok", newPassword: "new-pass-123", cookies: "c" };
  for (const refused of ["sms", "link", "oauth", "token", null]) {
    method = refused;
    await assert.rejects(real.changeOwnPassword(input), codeOf("wrong_password"), `method ${refused}`);
  }
  assert.deepEqual(state.calls, []);
  method = "pwd";
  await real.changeOwnPassword(input);
  assert.deepEqual(state.calls, ["set:new-pass-123", "session:fb-1:c", "passwordChanged"]);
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
