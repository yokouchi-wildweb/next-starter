// src/lib/authBackend/clientContract.ts
// 口 auth の画面の側(選ぶ点 authClient)の契約(defineBackendContract)。上流の実装・fake・フォークの実装が自分のテストから同じ契約を流す。
// 前提: 流す実装はアカウント authClientContractAccount(メールとパスワード)でログインできる状態で渡す
// (local は記憶の中のアプリのセッションで bind する。提供元の実装は偽の SDK にこのアカウントを置く)。
// アプリのセッションの操作のログインの結果({ accountId })は、それでログインした実装なら AuthClientSignIn.app にそのまま返ることも契約。
// 実装が扱わない操作は AuthOperationUnsupportedError を投げることが契約(宣言の provides に無い語)

import assert from "node:assert/strict";

import { defineBackendContract } from "@/lib/backends/node";

import type { AuthClientAdapter, AuthClientOperations, AuthClientSession } from "./clientAdapter";
import { AuthCredentialRejectedError, AuthOperationUnsupportedError } from "./errors";
import { createMemoryAppSession } from "./memoryAppSession";

/** 契約が使うアカウント。流す実装はこれでログインできる状態で渡す */
export const authClientContractAccount = {
  accountId: "contract-account",
  email: "contract@example.com",
  password: "contract-pass-123",
} as const;

function ops(adapter: AuthClientAdapter): AuthClientOperations<{ accountId: string }> {
  return adapter.bind(createMemoryAppSession([authClientContractAccount]));
}

/** 扱えれば結果、扱わなければ undefined(AuthOperationUnsupportedError だけを許す) */
async function supported<T>(run: () => Promise<T> | T): Promise<T | undefined> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof AuthOperationUnsupportedError) return undefined;
    throw error;
  }
}

/** 扱わない(Unsupported)か、資格の拒否なら通す */
async function rejectsOrUnsupported(run: () => Promise<unknown>, what: string) {
  try {
    await run();
  } catch (error) {
    if (error instanceof AuthOperationUnsupportedError) return;
    assert.ok(error instanceof AuthCredentialRejectedError, `${what}: unexpected ${String(error)}`);
    return;
  }
  assert.fail(`${what} was accepted`);
}

const { email, password } = authClientContractAccount;

export const authClientContract = defineBackendContract<AuthClientAdapter>("auth", [
  {
    name: "isConfigured は同期で configured か足りない名前を返す",
    run(adapter) {
      const result = adapter.isConfigured();
      assert.equal(typeof result.configured, "boolean");
      if (!result.configured) assert.ok(Array.isArray(result.missing));
    },
  },
  {
    name: "パスワードでログインし・ログアウトする(扱う実装)",
    async run(adapter) {
      const auth = ops(adapter);
      const signIn = await supported(() => auth.signInWithPassword({ email, password }));
      if (signIn === undefined) return;
      assert.ok(signIn.session.accountId);
      assert.equal(signIn.session.email, email);
      assert.ok(signIn.idToken === null || typeof signIn.idToken === "string");
      // アプリのセッションの操作でログインした実装は、その結果をそのまま app で返す。提供元でのログインは null
      if (signIn.idToken === null) assert.deepEqual(signIn.app, { accountId: authClientContractAccount.accountId });
      else assert.equal(signIn.app, null);
      await auth.signOut();
      await auth.signOut(); // ログインしていなくても成功
    },
  },
  {
    name: "誤ったパスワード・在らないアカウントは AuthCredentialRejectedError",
    async run(adapter) {
      const auth = ops(adapter);
      await rejectsOrUnsupported(() => auth.signInWithPassword({ email, password: "wrong-pass" }), "wrong password");
      await rejectsOrUnsupported(() => auth.signInWithPassword({ email: "nobody@example.com", password }), "unknown account");
    },
  },
  {
    name: "トークン: ログイン中は文字列、ログアウト後は null",
    async run(adapter) {
      const auth = ops(adapter);
      const signIn = await supported(() => auth.signInWithPassword({ email, password }));
      if (signIn === undefined) return;
      const token = await supported(() => auth.getIdToken());
      if (token === undefined) return;
      if (signIn.idToken !== null) assert.equal(typeof token, "string");
      await auth.signOut();
      assert.equal(await auth.getIdToken(), null);
    },
  },
  {
    name: "ログインの監視: 今の状態ですぐ呼ばれ、ログアウトで null になる(扱う実装)",
    async run(adapter) {
      const auth = ops(adapter);
      await supported(() => auth.signInWithPassword({ email, password }));
      const seen: (AuthClientSession | null)[] = [];
      const stop = await supported(() => auth.observeSession((session) => seen.push(session)));
      if (stop === undefined) return;
      await new Promise((resolve) => setTimeout(resolve, 0));
      assert.ok(seen.length >= 1, "listener was not called with the current state");
      assert.equal(seen.at(-1)?.email, email);
      await auth.signOut();
      await new Promise((resolve) => setTimeout(resolve, 0));
      assert.equal(seen.at(-1), null);
      stop();
    },
  },
  {
    name: "不正なコード・リンク・トークンは AuthCredentialRejectedError(扱わない実装は AuthOperationUnsupportedError)",
    async run(adapter) {
      const auth = ops(adapter);
      await rejectsOrUnsupported(() => auth.signInWithToken("not-a-token"), "signInWithToken");
      await rejectsOrUnsupported(() => auth.verifyPasswordResetCode("bad-code"), "verifyPasswordResetCode");
      await rejectsOrUnsupported(() => auth.confirmPasswordReset("bad-code", "new-pass-123"), "confirmPasswordReset");
      await rejectsOrUnsupported(() => auth.checkActionCode("bad-code"), "checkActionCode");
      await rejectsOrUnsupported(() => auth.applyActionCode("bad-code"), "applyActionCode");
      await rejectsOrUnsupported(
        () => auth.signInWithEmailLink({ email, url: "https://example.com/not-a-link" }),
        "signInWithEmailLink",
      );
    },
  },
  {
    name: "メールリンクの見分け: 扱う実装は真偽を同期で返す",
    async run(adapter) {
      const auth = ops(adapter);
      const plain = await supported(() => auth.isEmailSignInLink("https://example.com/"));
      if (plain === undefined) return;
      assert.equal(plain, false);
    },
  },
  {
    name: "パスワードの変更: 今のパスワードの誤りは AuthCredentialRejectedError",
    async run(adapter) {
      const auth = ops(adapter);
      await rejectsOrUnsupported(
        () => auth.changePassword({ email, currentPassword: "wrong-pass", newPassword: "new-pass-123" }),
        "changePassword",
      );
    },
  },
  {
    name: "電話番号: ログインしていなければ AuthCredentialRejectedError(扱わない実装は AuthOperationUnsupportedError)",
    async run(adapter) {
      const auth = ops(adapter);
      await rejectsOrUnsupported(
        () => auth.linkPhoneNumber({ phoneNumber: "+819012345678", mode: "add", challengeContainer: "recaptcha" }),
        "linkPhoneNumber",
      );
    },
  },
]);
