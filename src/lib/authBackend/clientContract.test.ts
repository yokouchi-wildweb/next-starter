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
let sharedLoad: typeof import("./firebaseClient/sharedLoad");
let errors: typeof import("./errors");

before(async () => {
  ({ authClientContract, authClientContractAccount } = await import("./clientContract"));
  ({ adapter: localAdapter } = await import("./plugs/authClient/local"));
  ops = await import("./firebaseClient/operations");
  sharedLoad = await import("./firebaseClient/sharedLoad");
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

/** 待っている約束の続きを流す */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test("firebase: SDK の読み込みに 1 度失敗しても、次の操作は読み直して通る。同時の操作は 1 度の読み込みを分け合う", async () => {
  const sdk = createFakeFirebaseClientSdk([authClientContractAccount]);
  const offline = new Error("Failed to load chunk");
  let loads = 0;
  const auth = ops.createFirebaseAuthClientOperations(
    sharedLoad.createSharedLoad(async () => {
      loads++;
      if (loads === 1) throw offline;
      return sdk;
    }),
  );
  const failed = await Promise.allSettled([auth.signOut(), auth.getIdToken()]);
  assert.deepEqual(failed.map((r) => r.status === "rejected" && r.reason), [offline, offline]);
  assert.equal(loads, 1);

  await Promise.all([auth.signOut(), auth.getIdToken()]);
  await auth.signOut();
  assert.equal(loads, 2);
});

test("firebase: SDK を読めなければ observeSession は listener を呼ばず onError に 1 回伝え、無ければ console.error に 1 回出す", async (t) => {
  const offline = new Error("Failed to load chunk");
  const auth = ops.createFirebaseAuthClientOperations(async () => {
    throw offline;
  });
  const logged = t.mock.method(console, "error", () => {});
  const sessions: unknown[] = [];
  const failures: unknown[] = [];
  auth.observeSession((session) => sessions.push(session), { onError: (error) => failures.push(error) });
  await settle();
  assert.deepEqual(failures, [offline]);
  assert.equal(logged.mock.callCount(), 0);

  auth.observeSession((session) => sessions.push(session));
  await settle();
  assert.equal(logged.mock.callCount(), 1);
  assert.deepEqual(sessions, []);
});

test("firebase: 聞くのを読み込みの失敗の前にやめれば、onError も console.error も呼ばない", async (t) => {
  const auth = ops.createFirebaseAuthClientOperations(async () => {
    throw new Error("Failed to load chunk");
  });
  const logged = t.mock.method(console, "error", () => {});
  let failures = 0;
  auth.observeSession(() => {}, { onError: () => void failures++ })();
  auth.observeSession(() => {})();
  await settle();
  assert.equal(failures, 0);
  assert.equal(logged.mock.callCount(), 0);
});
