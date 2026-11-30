// src/lib/authBackend/clientContract.test.ts
//
// 口 auth の画面の側(選ぶ点 authClient)の契約(./clientContract.ts)を上流の 2 つの実装に流す(外部通信なし・ブラウザの SDK を読まない)。
// - local: 本物の項目 plugs/authClient/local(記憶の中のアプリのセッションで bind)
// - firebase: 操作 firebaseClient/operations に偽の SDK の口を渡す(Firebase の誤りの名前 auth/… を同じ形で投げる)
// 実行: pnpm test src/lib/authBackend/clientContract.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, test } from "node:test";
import assert from "node:assert/strict";

import type { AuthClientAdapter } from "./clientAdapter";
import type { FirebaseClientSdk, FirebaseClientUser } from "./firebaseClient/operations";

function firebaseError(code: string): Error & { code: string } {
  return Object.assign(new Error(code), { code });
}

/** createFirebaseAuthClientOperations が呼ぶ SDK の口の偽物。accounts = ログインできるアカウント */
function createFakeFirebaseClientSdk(accounts: readonly { accountId: string; email: string; password: string }[]): FirebaseClientSdk {
  let current: FirebaseClientUser | null = null;
  const listeners = new Set<(user: FirebaseClientUser | null) => void>();
  const passwords = new Map(accounts.map((a) => [a.email, a.password]));
  const userOf = (account: { accountId: string; email: string }): FirebaseClientUser => ({
    uid: account.accountId,
    email: account.email,
    phoneNumber: null,
    getIdToken: async () => `token-${account.accountId}`,
    reload: async () => {},
  });
  const setCurrent = (user: FirebaseClientUser | null) => {
    current = user;
    for (const listener of listeners) listener(user);
  };
  const signIn = async (email: string, password: string) => {
    const account = accounts.find((a) => a.email === email);
    if (!account) throw firebaseError("auth/user-not-found");
    if (passwords.get(email) !== password) throw firebaseError("auth/wrong-password");
    const user = userOf(account);
    setCurrent(user);
    return { user };
  };
  return {
    currentUser: () => current,
    signInWithEmailAndPassword: signIn,
    async signInWithCustomToken() {
      throw firebaseError("auth/invalid-custom-token");
    },
    async signOut() {
      setCurrent(null);
    },
    onAuthStateChanged(listener) {
      listeners.add(listener);
      listener(current);
      return () => listeners.delete(listener);
    },
    async verifyPasswordResetCode() {
      throw firebaseError("auth/invalid-action-code");
    },
    async confirmPasswordReset() {
      throw firebaseError("auth/invalid-action-code");
    },
    async checkActionCode() {
      throw firebaseError("auth/expired-action-code");
    },
    async applyActionCode() {
      throw firebaseError("auth/invalid-action-code");
    },
    async signInWithEmailLink() {
      throw firebaseError("auth/invalid-action-code");
    },
    async updatePassword(user, newPassword) {
      if (user.email) passwords.set(user.email, newPassword);
    },
    createVerifier: () => ({ clear: () => {} }),
    async linkWithPhoneNumber() {
      return {
        async confirm() {
          throw firebaseError("auth/invalid-verification-code");
        },
      };
    },
    async verifyPhoneNumber() {
      return "verification-id";
    },
    async replacePhoneNumber() {
      throw firebaseError("auth/credential-already-in-use");
    },
  };
}

let authClientContract: typeof import("./clientContract").authClientContract;
let authClientContractAccount: typeof import("./clientContract").authClientContractAccount;
let localAdapter: AuthClientAdapter;
let ops: typeof import("./firebaseClient/operations");
let errors: typeof import("./errors");

before(async () => {
  ({ authClientContract, authClientContractAccount } = await import("./clientContract"));
  ({ adapter: localAdapter } = await import("./plugs/authClient/local"));
  ops = await import("./firebaseClient/operations");
  errors = await import("./errors");
});

function assertAllPass(report: Awaited<ReturnType<typeof authClientContract.run>>) {
  const failed = report.results.filter((r) => r.status !== "pass");
  assert.deepEqual(failed, []);
}

function firebaseAdapter(sdk: FirebaseClientSdk): AuthClientAdapter {
  const operations = ops.createFirebaseAuthClientOperations(async () => sdk);
  return { isConfigured: () => ({ configured: true }), bind: () => operations };
}

test("local は画面の側の口の契約を満たす", async () => {
  assertAllPass(await authClientContract.run(localAdapter));
});

test("firebase は画面の側の口の契約を満たす(偽の SDK の口)", async () => {
  assertAllPass(await authClientContract.run(firebaseAdapter(createFakeFirebaseClientSdk([authClientContractAccount]))));
});

test("local はログインとログアウトを渡したアプリのセッションで行い、トークンを返さず、ログインの結果をそのまま返す", async () => {
  const { createMemoryAppSession } = await import("./memoryAppSession");
  const app = createMemoryAppSession([authClientContractAccount]);
  const auth = localAdapter.bind(app);
  const result = await auth.signInWithPassword({ email: authClientContractAccount.email, password: authClientContractAccount.password });
  assert.equal(result.idToken, null);
  assert.deepEqual(result.app, { accountId: authClientContractAccount.accountId });
  assert.equal(app.current?.accountId, authClientContractAccount.accountId);
  await auth.signOut();
  assert.equal(app.current, null);
  assert.throws(() => auth.observeSession(() => {}), errors.AuthOperationUnsupportedError);
});

test("firebase: 電話番号の付け替えのぶつかりは AuthAccountExistsError(phoneNumber)、確認の部品は片づける", async () => {
  const sdk = createFakeFirebaseClientSdk([authClientContractAccount]);
  let cleared = 0;
  sdk.createVerifier = () => ({ clear: () => void cleared++ });
  const auth = ops.createFirebaseAuthClientOperations(async () => sdk);
  await auth.signInWithPassword({ email: authClientContractAccount.email, password: authClientContractAccount.password });
  const challenge = await auth.linkPhoneNumber({ phoneNumber: "+819012345678", mode: "replace", challengeContainer: "recaptcha" });
  await assert.rejects(challenge.confirm("123456"), (error: unknown) => error instanceof errors.AuthAccountExistsError && error.field === "phoneNumber");
  challenge.clear();
  challenge.clear();
  assert.equal(cleared, 1);
});

test("firebase: 聞くのを SDK を読む前にやめれば購読しない", async () => {
  const sdk = createFakeFirebaseClientSdk([authClientContractAccount]);
  let subscribed = 0;
  const original = sdk.onAuthStateChanged;
  sdk.onAuthStateChanged = (listener) => {
    subscribed++;
    return original(listener);
  };
  const auth = ops.createFirebaseAuthClientOperations(async () => sdk);
  const stop = auth.observeSession(() => {});
  stop();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(subscribed, 0);
});

test("メールリンクの見分けは SDK を読まずに字面で見る(動的リンクの中も)", () => {
  const link = "https://app.example.com/__/auth/action?mode=signIn&oobCode=abc&apiKey=k";
  assert.equal(ops.isFirebaseEmailSignInLink(link), true);
  assert.equal(ops.isFirebaseEmailSignInLink(`https://x.page.link/?link=${encodeURIComponent(link)}`), true);
  assert.equal(ops.isFirebaseEmailSignInLink("https://app.example.com/__/auth/action?mode=resetPassword&oobCode=abc"), false);
  assert.equal(ops.isFirebaseEmailSignInLink("not a url"), false);
});
