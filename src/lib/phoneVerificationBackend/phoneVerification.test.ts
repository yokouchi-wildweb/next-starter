// src/lib/phoneVerificationBackend/phoneVerification.test.ts
//
// 口 phoneVerification の契約(./contract.ts)を fake と firebase に流し、firebase の拒む物・消さないアカウント・インスタンスの片づけを確かめる
// (外部通信なし・本物の SDK を読まない。偽の Firebase が画面の SDK と Admin Auth の両方の役をする)。
// 実行: pnpm test src/lib/phoneVerificationBackend/phoneVerification.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, test } from "node:test";
import assert from "node:assert/strict";

import type { PhoneVerificationContractSubject } from "./contract";
import type { FirebasePhoneInstance, FirebasePhoneSdk } from "./firebaseClient/operations";

const PHONE = "+819012345678";
const NOW = Date.parse("2030-01-01T00:00:00Z");
const NOW_SECONDS = NOW / 1000;

function firebaseError(code: string): Error & { code: string } {
  return Object.assign(new Error(code), { code });
}

type Account = {
  uid: string;
  email?: string;
  phoneNumber?: string;
  providerData: { providerId: string }[];
  metadata: { creationTime: string };
};
type Claims = { uid: string; phone_number?: string; auth_time?: number; firebase?: { sign_in_provider?: string } };

const at = (seconds: number) => new Date(seconds * 1000).toUTCString();

/** 偽の Firebase: アカウント・トークン・届いたコードを持つ。log = 画面の SDK が呼ばれた順 */
function createStandInFirebase() {
  const accounts = new Map<string, Account>();
  const tokens = new Map<string, Claims>();
  const codes = new Map<string, string>();
  const log: string[] = [];
  const fail: Partial<Record<"send" | "confirm" | "token" | "clear" | "signOut" | "getUser" | "verify", Error>> = {};
  let next = 1;

  const sdk: FirebasePhoneSdk = {
    open(): FirebasePhoneInstance {
      log.push("open");
      return {
        createVerifier: () => ({
          clear() {
            log.push("clear");
            if (fail.clear) throw fail.clear;
          },
        }),
        async signInWithPhoneNumber(phoneNumber) {
          if (fail.send) throw fail.send;
          const code = String(200000 + next++);
          codes.set(phoneNumber, code);
          return {
            async confirm(input) {
              if (fail.confirm) throw fail.confirm;
              if (input !== code) throw firebaseError("auth/invalid-verification-code");
              const known = [...accounts.values()].find((a) => a.phoneNumber === phoneNumber);
              const account = known ?? { uid: `fb-${next++}`, phoneNumber, providerData: [{ providerId: "phone" }], metadata: { creationTime: at(NOW_SECONDS) } };
              accounts.set(account.uid, account);
              return {
                async getIdToken() {
                  if (fail.token) throw fail.token;
                  const token = `token-${next++}`;
                  tokens.set(token, { uid: account.uid, phone_number: phoneNumber, auth_time: NOW_SECONDS, firebase: { sign_in_provider: "phone" } });
                  return token;
                },
              };
            },
          };
        },
        async signOut() {
          log.push("signOut");
          if (fail.signOut) throw fail.signOut;
        },
        async dispose() {
          log.push("dispose");
        },
      };
    },
  };

  const auth = {
    async verifyIdToken(token: string, checkRevoked: boolean) {
      assert.equal(checkRevoked, true);
      if (fail.verify) throw fail.verify;
      const claims = tokens.get(token);
      if (!claims) throw firebaseError("auth/argument-error");
      if (!accounts.has(claims.uid)) throw firebaseError("auth/user-not-found");
      return claims;
    },
    async getUser(uid: string) {
      if (fail.getUser) throw fail.getUser;
      const account = accounts.get(uid);
      if (!account) throw firebaseError("auth/user-not-found");
      return account;
    },
    async deleteUser(uid: string) {
      accounts.delete(uid);
    },
  };

  return { accounts, tokens, codes, log, fail, sdk, getAuth: () => auth as unknown as import("firebase-admin/auth").Auth };
}

let contractModule: typeof import("./contract");
let fakeModule: typeof import("./fake");
let errors: typeof import("./errors");
let server: typeof import("./firebase/operations");
let client: typeof import("./firebaseClient/operations");

before(async () => {
  contractModule = await import("./contract");
  fakeModule = await import("./fake");
  errors = await import("./errors");
  server = await import("./firebase/operations");
  client = await import("./firebaseClient/operations");
});

const configured = () => ({ configured: true }) as const;

function firebaseSubject(standIn: ReturnType<typeof createStandInFirebase>): PhoneVerificationContractSubject {
  return {
    isConfigured: configured,
    server: { isConfigured: configured, bind: () => server.createFirebasePhoneVerificationOperations(standIn.getAuth, { now: () => NOW }) },
    client: { isConfigured: configured, bind: client.createFirebasePhoneVerificationClient(async () => standIn.sdk) },
    receivedCode(phoneNumber: string) {
      const code = standIn.codes.get(phoneNumber);
      if (!code) throw new Error("no code was sent to this number");
      return code;
    },
  };
}

/** firebase のサーバーの操作。コードの置き場はどの操作を読んでも投げる(表が無くても動く) */
const untouchedStore = new Proxy({} as import("./adapter").PhoneCodeStore, {
  get: (_target, name) => assert.fail(`the code store was read: ${String(name)}`),
});
const serverOf = (standIn: ReturnType<typeof createStandInFirebase>) => firebaseSubject(standIn).server.bind(untouchedStore);

const clientOf = (standIn: ReturnType<typeof createStandInFirebase>) =>
  firebaseSubject(standIn).client.bind({ requestCode: async () => ({ kind: "client" }) });

const failed = (reason: string, cause: unknown) => (error: unknown) =>
  error instanceof errors.PhoneVerificationFailedError && error.reason === reason && error.cause === cause;

const rejected = (reason: string) => (error: unknown) => error instanceof errors.PhoneVerificationRejectedError && error.reason === reason;

test("fake は契約を満たす(サーバーがコードを照合する形。サーバーと画面の道具 codeSender.ts で作る)", async () => {
  const report = await contractModule.phoneVerificationContract.run({ isConfigured: configured, ...fakeModule.createFakePhoneVerification() });
  assert.deepEqual(report.results.filter((r) => r.status !== "pass"), []);
});

test("firebase は契約を満たす(提供元が照合する形、偽の Firebase)", async () => {
  const report = await contractModule.phoneVerificationContract.run(firebaseSubject(createStandInFirebase()));
  assert.deepEqual(report.results.filter((r) => r.status !== "pass"), []);
});

test("firebase のサーバー: 始めても確かめても、コードの置き場を読まない", async () => {
  const standIn = createStandInFirebase();
  const adapter = serverOf(standIn);
  assert.deepEqual(await adapter.start({ userId: "u", phoneNumber: PHONE, ip: null, resendAt: new Date(NOW) }), { kind: "client" });
});

test("firebase のサーバー: 電話のログインの新しいトークンだけを通す", async () => {
  const standIn = createStandInFirebase();
  const adapter = serverOf(standIn);
  standIn.accounts.set("a", { uid: "a", providerData: [], metadata: { creationTime: at(0) } });
  const good: Claims = { uid: "a", phone_number: PHONE, auth_time: NOW_SECONDS, firebase: { sign_in_provider: "phone" } };
  const confirm = (claims: Claims) => {
    standIn.tokens.set("t", claims);
    return adapter.confirm({ userId: "u", phoneNumber: PHONE, proof: { kind: "token", token: "t" } });
  };
  assert.equal((await confirm(good)).phoneNumber, PHONE);
  assert.equal((await confirm({ ...good, auth_time: NOW_SECONDS - server.PHONE_PROOF_MAX_AGE_SECONDS })).phoneNumber, PHONE);
  // 番号を持つアカウントでも、電話のコード以外のログインのトークンは番号の証しにならない
  for (const method of ["password", "custom", "google.com", "emailLink", "anonymous", "unknown-method", undefined]) {
    await assert.rejects(confirm({ ...good, firebase: { sign_in_provider: method } }), rejected("invalid"), String(method));
  }
  await assert.rejects(confirm({ ...good, firebase: undefined }), rejected("invalid"));
  await assert.rejects(confirm({ ...good, auth_time: undefined }), rejected("invalid"));
  await assert.rejects(confirm({ ...good, auth_time: NOW_SECONDS - server.PHONE_PROOF_MAX_AGE_SECONDS - 1 }), rejected("expired"));
  await assert.rejects(confirm({ ...good, phone_number: undefined }), rejected("mismatch"));
  await assert.rejects(confirm({ ...good, phone_number: "+819000000000" }), rejected("mismatch"));
  await assert.rejects(confirm({ ...good, uid: "gone" }), rejected("invalid"));
});

test("firebase のサーバー: 期限切れ・失効・無効化のトークンは拒み、通信の障害はそのまま投げる。code の証しは扱わない", async () => {
  const standIn = createStandInFirebase();
  const adapter = serverOf(standIn);
  const confirm = () => adapter.confirm({ userId: "u", phoneNumber: PHONE, proof: { kind: "token", token: "t" } });
  standIn.fail.verify = firebaseError("auth/id-token-expired");
  await assert.rejects(confirm(), rejected("expired"));
  for (const code of ["auth/id-token-revoked", "auth/user-disabled"]) {
    standIn.fail.verify = firebaseError(code);
    await assert.rejects(confirm(), rejected("invalid"), code);
  }
  const outage = (standIn.fail.verify = firebaseError("auth/internal-error"));
  await assert.rejects(confirm(), (error: unknown) => error === outage);
  await assert.rejects(
    adapter.confirm({ userId: "u", phoneNumber: PHONE, proof: { kind: "code", challengeId: "c", code: "1" } }),
    errors.PhoneVerificationUnsupportedError,
  );
});

test("firebase の discard: この確認で出来た電話だけのアカウントだけを消す", async () => {
  const phoneOnly = { phoneNumber: PHONE, providerData: [{ providerId: "phone" }], metadata: { creationTime: at(NOW_SECONDS) } };
  const cases: { name: string; account: Omit<Account, "uid">; app?: boolean; kept: boolean }[] = [
    { name: "新しい電話だけ", account: phoneOnly, kept: false },
    { name: "作成の時刻のずれが幅の中", account: { ...phoneOnly, metadata: { creationTime: at(NOW_SECONDS - 10) } }, kept: false },
    { name: "前からある電話だけ", account: { ...phoneOnly, metadata: { creationTime: at(NOW_SECONDS - 11) } }, kept: true },
    { name: "作成の時刻が読めない", account: { ...phoneOnly, metadata: { creationTime: "" } }, kept: true },
    { name: "パスワードも持つ", account: { ...phoneOnly, providerData: [{ providerId: "password" }, { providerId: "phone" }] }, kept: true },
    { name: "メールを持つ", account: { ...phoneOnly, email: "a@example.com" }, kept: true },
    { name: "手段が無い", account: { ...phoneOnly, providerData: [] }, kept: true },
    { name: "アプリの利用者の物(カスタムトークンに番号を結んだ物も電話だけに見える)", account: phoneOnly, app: true, kept: true },
  ];
  for (const { name, account, app = false, kept } of cases) {
    const standIn = createStandInFirebase();
    standIn.accounts.set("a", { uid: "a", ...account });
    standIn.tokens.set("t", { uid: "a", phone_number: PHONE, auth_time: NOW_SECONDS, firebase: { sign_in_provider: "phone" } });
    const confirmed = await serverOf(standIn).confirm({ userId: "u", phoneNumber: PHONE, proof: { kind: "token", token: "t" } });
    assert.equal(standIn.accounts.has("a"), true, `${name}: confirm だけでは消さない`);
    await confirmed.discard({
      async isAppAccount(accountId) {
        assert.equal(accountId, "a");
        return app;
      },
    });
    assert.equal(standIn.accounts.has("a"), kept, name);
  }
});

test("firebase の discard: 失敗は投げずログに 1 行、番号・トークン・id・誤りの文は書かない。判断できなければ消さない", async (t) => {
  const warned = t.mock.method(console, "warn", () => {});
  const standIn = createStandInFirebase();
  standIn.accounts.set("account-id", { uid: "account-id", phoneNumber: PHONE, providerData: [{ providerId: "phone" }], metadata: { creationTime: at(NOW_SECONDS) } });
  standIn.tokens.set("secret-token", { uid: "account-id", phone_number: PHONE, auth_time: NOW_SECONDS, firebase: { sign_in_provider: "phone" } });
  const confirmed = await serverOf(standIn).confirm({ userId: "user-id", phoneNumber: PHONE, proof: { kind: "token", token: "secret-token" } });
  await confirmed.discard({
    async isAppAccount() {
      throw new Error(`db failed for ${PHONE}`);
    },
  });
  standIn.fail.getUser = firebaseError("auth/internal-error");
  await confirmed.discard({ isAppAccount: async () => false });
  assert.equal(standIn.accounts.has("account-id"), true);
  assert.equal(warned.mock.callCount(), 2);
  const lines = JSON.stringify(warned.mock.calls.map((call) => call.arguments));
  assert.match(lines, /auth\/internal-error/);
  for (const secret of [PHONE, "secret-token", "account-id", "user-id"]) assert.ok(!lines.includes(secret), secret);
});

const CLOSED = ["open", "clear", "signOut", "dispose"];

test("firebase の画面: 成功でトークンを返し、インスタンスを片づける。続きは 1 回で終わる", async () => {
  const standIn = createStandInFirebase();
  const challenge = await clientOf(standIn).start({ phoneNumber: PHONE, container: "c" });
  assert.deepEqual(standIn.log, ["open"]);
  const code = standIn.codes.get(PHONE) ?? "";
  const proof = await challenge.confirm(code);
  assert.equal(proof.kind, "token");
  assert.deepEqual(standIn.log, CLOSED);
  await assert.rejects(challenge.confirm(code), rejected("expired"));
  challenge.clear();
  assert.deepEqual(standIn.log, CLOSED);
});

test("firebase の画面: コードの誤りは残して打ち直せる。clear で片づく", async () => {
  const standIn = createStandInFirebase();
  const challenge = await clientOf(standIn).start({ phoneNumber: PHONE, container: "c" });
  await assert.rejects(challenge.confirm("000000"), rejected("invalid"));
  assert.deepEqual(standIn.log, ["open"]);
  challenge.clear();
  challenge.clear();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(standIn.log, CLOSED);
});

test("firebase の画面: 送れない・期限切れ・ログインの後の通信以外の失敗でも片づける。片づけの失敗は結果を変えない", async () => {
  const sent = createStandInFirebase();
  sent.fail.send = firebaseError("auth/too-many-requests");
  await assert.rejects(clientOf(sent).start({ phoneNumber: PHONE, container: "c" }), (error: unknown) => {
    return error instanceof errors.PhoneVerificationRateLimitedError && error.retryAt === null && error.cause === sent.fail.send;
  });
  assert.deepEqual(sent.log, CLOSED);

  const expired = createStandInFirebase();
  const first = await clientOf(expired).start({ phoneNumber: PHONE, container: "c" });
  expired.fail.confirm = firebaseError("auth/code-expired");
  await assert.rejects(first.confirm("1"), rejected("expired"));
  assert.deepEqual(expired.log, CLOSED);

  const offline = createStandInFirebase();
  const second = await clientOf(offline).start({ phoneNumber: PHONE, container: "c" });
  const outage = (offline.fail.token = firebaseError("auth/internal-error"));
  offline.fail.clear = new Error("already cleared");
  offline.fail.signOut = new Error("already gone");
  await assert.rejects(second.confirm(offline.codes.get(PHONE) ?? ""), failed("unavailable", outage));
  assert.deepEqual(offline.log, CLOSED);
});

test("firebase の画面: 送る時の Firebase の誤りは中立な理由になる(元の誤りは cause)", async () => {
  const cases = [
    ["auth/invalid-phone-number", "invalidNumber"],
    ["auth/missing-phone-number", "invalidNumber"],
    ["auth/captcha-check-failed", "humanCheckFailed"],
    ["auth/invalid-app-credential", "humanCheckFailed"],
    ["auth/missing-app-credential", "humanCheckFailed"],
    ["auth/network-request-failed", "network"],
    ["auth/operation-not-allowed", "unavailable"],
    ["auth/some-new-name", "unavailable"],
  ] as const;
  for (const [code, reason] of cases) {
    const standIn = createStandInFirebase();
    const cause = (standIn.fail.send = firebaseError(code));
    await assert.rejects(clientOf(standIn).start({ phoneNumber: PHONE, container: "c" }), failed(reason, cause), code);
    assert.deepEqual(standIn.log, CLOSED, code);
  }
  // SDK を読めない・設定が無い(名前の無い誤り)
  const missing = new Error("not configured");
  const operations = client.createFirebasePhoneVerificationClient(async () => {
    throw missing;
  })({ requestCode: async () => ({ kind: "client" }) });
  await assert.rejects(operations.start({ phoneNumber: PHONE, container: "c" }), failed("unavailable", missing));
});

test("firebase の画面: 確かめる間の通信の失敗は続きを残し、同じ続きで試し直せる", async () => {
  // コードを照らす時の失敗
  const checking = createStandInFirebase();
  const first = await clientOf(checking).start({ phoneNumber: PHONE, container: "c" });
  const network = firebaseError("auth/network-request-failed");
  checking.fail.confirm = network;
  await assert.rejects(first.confirm(checking.codes.get(PHONE) ?? ""), failed("network", network));
  assert.deepEqual(checking.log, ["open"]);
  delete checking.fail.confirm;
  assert.equal((await first.confirm(checking.codes.get(PHONE) ?? "")).kind, "token");
  assert.deepEqual(checking.log, CLOSED);

  // ログインの後、トークンを取る時の失敗: コードはもう通らないので、同じコードならログインし直さない
  const token = createStandInFirebase();
  const second = await clientOf(token).start({ phoneNumber: PHONE, container: "c" });
  const code = token.codes.get(PHONE) ?? "";
  token.fail.token = network;
  await assert.rejects(second.confirm(code), failed("network", network));
  assert.deepEqual(token.log, ["open"]);
  delete token.fail.token;
  // 違うコードは前のログインでは通さない
  await assert.rejects(second.confirm("000000"), rejected("invalid"));
  token.fail.confirm = firebaseError("auth/code-expired");
  assert.equal((await second.confirm(code)).kind, "token");
  assert.deepEqual(token.log, CLOSED);
});

test("firebase の画面: 確かめている間に clear されたら証しを渡さない", async () => {
  const standIn = createStandInFirebase();
  const challenge = await clientOf(standIn).start({ phoneNumber: PHONE, container: "c" });
  const pending = challenge.confirm(standIn.codes.get(PHONE) ?? "");
  challenge.clear();
  await assert.rejects(pending, rejected("expired"));
  assert.deepEqual(standIn.log, CLOSED);
});

test("firebase の画面: サーバーが送る形(sent)の結果は扱わず、SDK を読まない", async () => {
  const bind = client.createFirebasePhoneVerificationClient(async () => assert.fail("the SDK was loaded"));
  const operations = bind({ requestCode: async () => ({ kind: "sent", challengeId: "c", expiresAt: at(0), resendAt: at(0) }) });
  await assert.rejects(operations.start({ phoneNumber: PHONE, container: "c" }), errors.PhoneVerificationUnsupportedError);
});
