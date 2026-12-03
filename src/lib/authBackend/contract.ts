// src/lib/authBackend/contract.ts
// 口 auth の契約(defineBackendContract)。上流の実装・fake・フォークの実装が自分のテストから同じ契約を流す。
// 各件は記憶の中の store で bind する(store を読まない実装は無視する)。実装が扱わない操作・資格は
// AuthOperationUnsupportedError を投げることが契約(宣言の provides に無い語)

import assert from "node:assert/strict";

import { defineBackendContract } from "@/lib/backends/node";

import type { AuthAdapter, AuthOperations } from "./adapter";
import {
  AuthAccountExistsError,
  AuthAccountNotFoundError,
  AuthCredentialRejectedError,
  AuthOperationUnsupportedError,
} from "./errors";
import { createMemoryCredentialStore } from "./memoryStore";

function ops(adapter: AuthAdapter): AuthOperations {
  return adapter.bind(createMemoryCredentialStore());
}

/** 扱えれば結果、扱わなければ undefined(AuthOperationUnsupportedError だけを許す) */
async function supported<T>(run: () => Promise<T>): Promise<T | undefined> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof AuthOperationUnsupportedError) return undefined;
    throw error;
  }
}

export const authContract = defineBackendContract<AuthAdapter>("auth", [
  {
    name: "isConfigured は同期で configured か足りない名前を返す",
    run(adapter) {
      const result = adapter.isConfigured();
      assert.equal(typeof result.configured, "boolean");
      if (!result.configured) assert.ok(Array.isArray(result.missing));
    },
  },
  {
    name: "アカウントを作り・読み・メールで探し・変え・消す",
    async run(adapter) {
      const auth = ops(adapter);
      const { accountId } = await auth.createAccount({ email: "a@example.com", password: "pw-123456", displayName: "A" });
      assert.ok(accountId);
      const got = await auth.getAccount(accountId);
      assert.equal(got?.email, "a@example.com");
      assert.equal(got?.disabled, false);
      assert.deepEqual(got?.linkedProviders, []); // メールとパスワードで作ったアカウントは外部の提供元を持たない
      assert.equal(got?.hasPassword, true); // パスワードで作ったアカウントはメールとパスワードでログインできる
      assert.equal(typeof auth.accountIssuer(), "string");
      assert.equal((await auth.findAccountByEmail("a@example.com"))?.accountId, accountId);
      assert.equal(await auth.findAccountByEmail("none@example.com"), null);
      await auth.updateAccount(accountId, { email: "b@example.com", disabled: true, phoneNumber: "+819012345678" });
      const updated = await auth.getAccount(accountId);
      assert.equal(updated?.email, "b@example.com");
      assert.equal(updated?.disabled, true);
      assert.equal(updated?.phoneNumber, "+819012345678");
      await auth.updateAccount(accountId, { phoneNumber: null });
      assert.equal((await auth.getAccount(accountId))?.phoneNumber, null);
      await auth.deleteAccount(accountId);
      assert.equal(await auth.getAccount(accountId), null);
      await auth.deleteAccount(accountId); // 2 度目も成功
    },
  },
  {
    name: "同じメールは AuthAccountExistsError、在らないアカウントの更新は AuthAccountNotFoundError",
    async run(adapter) {
      const auth = ops(adapter);
      await auth.createAccount({ email: "dup@example.com", password: "pw-123456" });
      await assert.rejects(auth.createAccount({ email: "dup@example.com", password: "pw-123456" }), AuthAccountExistsError);
      const { accountId } = await auth.createAccount({ email: "other@example.com", password: "pw-123456" });
      await assert.rejects(auth.updateAccount(accountId, { email: "dup@example.com" }), AuthAccountExistsError);
      await assert.rejects(auth.updateAccount("missing", { displayName: "x" }), AuthAccountNotFoundError);
    },
  },
  {
    name: "パスワードの資格: 扱う実装は正しければ通し誤りを拒む",
    async run(adapter) {
      const auth = ops(adapter);
      const { accountId } = await auth.createAccount({ email: "pw@example.com", password: "right-pass" });
      const ok = await supported(() => auth.verifyCredential({ kind: "password", email: "pw@example.com", password: "right-pass" }));
      if (ok === undefined) return;
      assert.equal(ok.accountId, accountId);
      assert.equal(ok.method, "pwd");
      assert.equal(typeof ok.issuer, "string");
      await assert.rejects(
        auth.verifyCredential({ kind: "password", email: "pw@example.com", password: "wrong-pass" }),
        AuthCredentialRejectedError,
      );
      await assert.rejects(
        auth.verifyCredential({ kind: "password", email: "nobody@example.com", password: "right-pass" }),
        AuthCredentialRejectedError,
      );
      await auth.updateAccount(accountId, { disabled: true });
      await assert.rejects(
        auth.verifyCredential({ kind: "password", email: "pw@example.com", password: "right-pass" }),
        AuthCredentialRejectedError,
      );
    },
  },
  {
    name: "トークンの資格: 扱う実装は不正なトークンを拒む",
    async run(adapter) {
      const auth = ops(adapter);
      try {
        await auth.verifyCredential({ kind: "idToken", token: "not-a-token" });
      } catch (error) {
        if (error instanceof AuthOperationUnsupportedError) return;
        assert.ok(error instanceof AuthCredentialRejectedError, `unexpected ${String(error)}`);
        return;
      }
      assert.fail("invalid token was accepted");
    },
  },
  {
    name: "失効は在らないアカウントでも成功する",
    async run(adapter) {
      const auth = ops(adapter);
      const { accountId } = await auth.createAccount({ email: "rv@example.com", password: "pw-123456" });
      await auth.revokeSessions(accountId);
      await auth.revokeSessions("missing");
    },
  },
  {
    name: "メールリンク: 扱う実装は URL を返す",
    async run(adapter) {
      const auth = ops(adapter);
      await auth.createAccount({ email: "link@example.com", password: "pw-123456" });
      for (const input of [
        { kind: "signIn", email: "link@example.com", continueUrl: "https://example.com/done" },
        { kind: "passwordReset", email: "link@example.com", continueUrl: "https://example.com/password/reset" },
        { kind: "changeEmail", email: "link@example.com", newEmail: "new@example.com", continueUrl: "https://example.com/email/verify" },
      ] as const) {
        const url = await supported(() => auth.createEmailLink(input));
        if (url === undefined) return;
        assert.ok(url.startsWith("http"), `not a url: ${url}`);
      }
    },
  },
]);
