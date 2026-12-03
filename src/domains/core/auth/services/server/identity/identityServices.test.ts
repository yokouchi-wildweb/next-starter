// src/domains/core/auth/services/server/identity/identityServices.test.ts
//
// 身元の公開の口(auth.identityServices)と発行元の読み替えの検査(DB・提供元なし。user の書き手と口 auth は偽物)。
// - issuerReading: 外部の身元から作る行の provider_type(LINE = line・Google = google.com・X = twitter.com・ほか oidc、Firebase・local は断る)
// - findByIdentity: 身元の表で引き、秘匿カラムを null にする / listByIssuer: 身元の表の user_id の絞りとページ
// - user の受け口 userProviderAccount の auth の項目: 作る(409 の写し)・消す・復元のパスワード(local は何もしない、失敗は 500)
// - createWithIdentity: identity → 読み替えた provider_type で書き手 createSignupUser へ、同じ TX で身元の行と login の許可(戻りは古い列を渡さない)/
//   account → prepareSignupAccount(取引の外: 意図 → 口でアカウント。同じメールは 409)→ 行と身元(選んだ口の発行元)と意図を閉じる同じ TX /
//   戻る利用者が選んだ実装のアカウントを持てば作らずにパスワードを替える / discardSignupAccount は作ったアカウントを消す
// 実行: pnpm test src/domains/core/auth/services/server/identity/identityServices.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { after, before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

import { DomainError } from "@/lib/errors";

const calls: string[] = [];
const state = {
  found: null as Record<string, unknown> | null,
  insertError: null as unknown,
  createError: null as unknown,
  lastSearch: null as Record<string, unknown> | null,
  lastCreate: null as Record<string, unknown> | null,
  isNewUser: true,
  /** 選んだ実装(Firebase)の身元の subject(providerAccountOf の元。null = 身元なし) */
  accountSubject: "acc-1" as string | null,
  /** 提供元のアカウントにつながる外部の提供元(空 = メールとパスワードのアカウント) */
  linkedProviders: [] as Array<{ providerId: string; uid: string }>,
  hasPassword: true,
};

const LINE = "https://access.line.me#provider=P1";
mock.module("@/lib/line", { namedExports: { lineIssuer: () => LINE } });

// 身元の表は偽物(引く・結ぶ・login の許可を calls に残す)
mock.module("../connections/store", {
  namedExports: {
    LOGIN_USE: "login",
    findIdentity: async (key: { issuer: string; subject: string }) => {
      calls.push(`identity:${key.issuer}:${key.subject}`);
      return state.found ? { id: "idn-1", user_id: state.found.id } : null;
    },
    findGrant: async () => ({ id: "g-1" }),
    linkIdentity: async (input: { userId: string; issuer: string; subject: string }, tx: { label?: string }) => {
      calls.push(`link:${input.userId}:${input.issuer}:${input.subject}:${tx?.label ?? "-"}`);
      return { id: "idn-1", user_id: input.userId };
    },
    ensureLoginGrant: async (identityId: string) => void calls.push(`grant:login:${identityId}`),
    upsertPasswordCredential: async (identityId: string, hash: string, tx: { label?: string }) =>
      void calls.push(`credential:${identityId}:${hash}:${tx?.label ?? "-"}`),
    LOGIN_USE: "login",
    userIdsWithIssuerSql: (issuer: string) => ({ issuer }),
    findIdentityOfUser: async (_userId: string, issuer: string) =>
      issuer === FIREBASE && state.accountSubject ? { id: "idn-acc", issuer, subject: state.accountSubject } : null,
  },
});
mock.module("@/domains/core/user/services/server/finders/findIdentityUser", {
  namedExports: {
    findIdentityUser: async (userId: string) => (userId === "u-demo" ? { id: userId, isDemo: true } : { id: userId, isDemo: false, providerType: "email", providerUid: "acc-1" }),
  },
});

mock.module("@/domains/core/user/services/server/userService", {
  namedExports: {
    userService: {
      findIdentityUser: async (userId: string) => {
        calls.push(`user:${userId}`);
        return state.found;
      },
      search: async (params: Record<string, unknown>) => {
        state.lastSearch = params;
        return { results: [{ id: "u1" }], total: 1 };
      },
      createSignupUser: async (input: Record<string, unknown>) => {
        state.lastCreate = input;
        calls.push(`createSignupUser:${input.providerType ?? "-"}:${input.providerUid ?? "-"}:${input.existingUserId ?? "new"}`);
        if (state.insertError) throw state.insertError;
        const id = (input.existingUserId as string | null) ?? "new";
        return { user: { id }, isNewUser: !input.existingUserId, isRejoin: Boolean(input.existingUserId) };
      },
    },
  },
});

// 資格の操作の意図の表は偽物(積む・id を足す・閉じるを calls に残す)
let intentSeq = 0;
/** 作成の意図が作ったアカウント(createdAccountOf の元) */
const createdAccounts = new Map<string, string>();
mock.module("@/domains/core/auth/services/server/credentials/intentStore", {
  namedExports: {
    describeIntentError: (error: unknown) => String(error),
    intentStore: {
      open: async (input: { operation: string }) => {
        intentSeq += 1;
        calls.push(`intent:open:${input.operation}`);
        return `i${intentSeq}`;
      },
      recordAccount: async (id: string, accountId: string) => {
        createdAccounts.set(id, accountId);
        calls.push(`intent:account:${id}:${accountId}`);
      },
      createdAccountOf: async (id: string) => createdAccounts.get(id) ?? null,
      close: async (id: string, status: string, options: { userId?: string | null; tx?: { label?: string } } = {}) =>
        void calls.push(`intent:${status}:${id}${options.userId ? `:${options.userId}` : ""}${options.tx ? `:${options.tx.label ?? "tx"}` : ""}`),
      listStale: async () => [],
    },
  },
});

// 節目の TX は偽物(呼び手の tx をそのまま渡す)
mock.module("@/domains/core/user/services/server/lifecycle", {
  namedExports: {
    withUserLifecycleTransaction: async (tx: unknown, fn: (tx: unknown) => Promise<unknown>) => fn(tx ?? { label: "lifecycle-tx" }),
    queueAfterCommit: () => {},
  },
});

const FIREBASE = "https://securetoken.google.com/demo-project";
let m: typeof import("./index");
let reading: typeof import("./issuerReading");
before(async () => {
  m = await import("./index");
  reading = await import("./issuerReading");
  const { setAuthAdapterOverride, AuthAccountExistsError } = await import("@/lib/authBackend/server");
  setAuthAdapterOverride({
    isConfigured: () => ({ configured: true }),
    bind: () =>
      ({
        createAccount: async (input: { email: string }) => {
          calls.push(`createAccount:${input.email}`);
          if (state.createError === "exists") throw new AuthAccountExistsError("email");
          if (state.createError) throw state.createError;
          return { accountId: "acc-1" };
        },
        deleteAccount: async (accountId: string) => {
          calls.push(`deleteAccount:${accountId}`);
        },
        accountIssuer: () => FIREBASE,
        getAccount: async (accountId: string) => ({ accountId, email: null, phoneNumber: null, disabled: false, linkedProviders: state.linkedProviders, hasPassword: state.hasPassword }),
        updateAccount: async (accountId: string, input: { password?: string }) => {
          calls.push(`updateAccount:${accountId}:${input.password}`);
          if (state.createError) throw state.createError;
        },
      }) as unknown as import("@/lib/authBackend/server").AuthOperations,
  });
});

after(async () => {
  const { setAuthAdapterOverride } = await import("@/lib/authBackend/server");
  setAuthAdapterOverride(null);
});

beforeEach(() => {
  calls.length = 0;
  state.found = null;
  state.insertError = null;
  state.createError = null;
  state.lastSearch = null;
  state.lastCreate = null;
  state.isNewUser = true;
  state.accountSubject = "acc-1";
  state.linkedProviders = [];
  state.hasPassword = true;
  intentSeq = 0;
  createdAccounts.clear();
  mock.method(console, "error", () => {});
});

const isStatus = (status: number) => (error: unknown) => error instanceof DomainError && error.status === status;

test("issuerReading: 外部の身元から作る行の provider_type(Firebase・local は 500)", () => {
  assert.equal(reading.providerTypeToCreate(LINE), "line");
  assert.equal(reading.providerTypeToCreate("https://accounts.google.com"), "google.com");
  assert.equal(reading.providerTypeToCreate("https://x.com"), "twitter.com");
  assert.equal(reading.providerTypeToCreate("https://other.example"), "oidc");
  assert.throws(() => reading.providerTypeToCreate(FIREBASE), isStatus(500));
  assert.throws(() => reading.providerTypeToCreate("local"), isStatus(500));
});

test("findByIdentity: 身元の表で引き、その利用者の秘匿カラムを null にする。居なければ null", async () => {
  assert.equal(await m.findByIdentity({ issuer: "local", subject: "s1" }), null);
  assert.deepEqual(calls, ["identity:local:s1"]);
  state.found = { id: "u1", localPassword: "hash" };
  assert.deepEqual(await m.findByIdentity({ issuer: "local", subject: "s1" }), { id: "u1", localPassword: null });
});

test("listByIssuer: 身元の表の user_id で絞り(古い列で絞らない)、page・limit を渡す", async () => {
  const result = await m.listByIssuer(LINE, { page: 2, limit: 20 });
  assert.deepEqual(result, { results: [{ id: "u1" }], total: 1 });
  assert.equal(state.lastSearch?.page, 2);
  assert.equal(state.lastSearch?.limit, 20);
  assert.equal(state.lastSearch?.where, undefined);
  assert.ok(state.lastSearch?.extraWhere);
});

const signup = { entry: "signup", method: "line" };
const base = { email: "a@example.com", name: "たろう", signup };

test("createWithIdentity identity: 外部の身元で書き手へ(読み替えた古い列)、同じ TX で身元の行と login の許可。戻りは古い列を渡さない", async () => {
  const result = await m.createWithIdentity({ ...base, identity: { issuer: LINE, subject: "U1" }, ip: "203.0.113.1" });
  assert.equal(result.isNewUser, true);
  assert.deepEqual(result.identity, { issuer: LINE, subject: "U1" });
  assert.deepEqual(calls, ["createSignupUser:line:U1:new", `link:new:${LINE}:U1:lifecycle-tx`, "grant:login:idn-1"]);
  assert.deepEqual(state.lastCreate?.tx, { label: "lifecycle-tx" });
  assert.equal(state.lastCreate?.name, "たろう");
  assert.deepEqual(state.lastCreate?.signup, signup);
  assert.equal(state.lastCreate?.ip, "203.0.113.1");
  await assert.rejects(m.createWithIdentity({ ...base, identity: { issuer: FIREBASE, subject: "x" } }), isStatus(500));

  calls.length = 0;
  const back = await m.createWithIdentity({ ...base, identity: { issuer: "local", subject: "s-1" }, existingUserId: "u-old" });
  assert.equal(back.isRejoin, true);
  assert.deepEqual(calls, ["createSignupUser:-:-:u-old", "link:u-old:local:s-1:lifecycle-tx", "grant:login:idn-1"]);
});

test("createWithIdentity account: 取引の外で意図 → 口でアカウント、行と身元と意図を閉じるのは同じ TX(選んだ実装の provider_type)", async () => {
  const { prepareSignupAccount } = await import("./createWithIdentity");
  const prepared = await prepareSignupAccount({ email: "a@example.com", password: "pw-123456" });
  await m.createWithIdentity({ ...base, account: prepared, role: "user" });
  assert.deepEqual(calls, [
    "intent:open:create_account",
    "createAccount:a@example.com",
    "intent:account:i1:acc-1",
    "createSignupUser:email:acc-1:new",
    `link:new:${FIREBASE}:acc-1:lifecycle-tx`,
    "grant:login:idn-1",
    "intent:done:i1:new:lifecycle-tx",
  ]);
  assert.equal(state.lastCreate?.email, "a@example.com");
  assert.equal(state.lastCreate?.role, "user");
});

test("createWithIdentity account: 戻る利用者が選んだ実装のアカウントを持てば作らずにパスワードを替える", async () => {
  const { prepareSignupAccount } = await import("./createWithIdentity");
  const prepared = await prepareSignupAccount({ email: "a@example.com", password: "pw-new-123", existingUserId: "u-old" });
  await m.createWithIdentity({ ...base, account: prepared, existingUserId: "u-old" });
  assert.deepEqual(calls, [
    "intent:open:set_password",
    "updateAccount:acc-1:pw-new-123",
    "createSignupUser:-:-:u-old",
    `link:u-old:${FIREBASE}:acc-1:lifecycle-tx`,
    "grant:login:idn-1",
    "intent:done:i1:u-old:lifecycle-tx",
  ]);
});

test("prepareSignupAccount: 同じメールは 409、ほかの提供元の誤りはそのまま。discardSignupAccount は作ったアカウントを消す", async () => {
  const { prepareSignupAccount, discardSignupAccount } = await import("./createWithIdentity");
  state.createError = "exists";
  await assert.rejects(prepareSignupAccount({ email: "a@example.com", password: "pw" }), isStatus(409));
  state.createError = new Error("provider down");
  await assert.rejects(prepareSignupAccount({ email: "a@example.com", password: "pw" }), /provider down/);
  state.createError = null;
  calls.length = 0;
  const prepared = await prepareSignupAccount({ email: "a@example.com", password: "pw" });
  state.insertError = new Error("insert failed");
  await assert.rejects(m.createWithIdentity({ ...base, account: prepared }), /insert failed/);
  await discardSignupAccount(prepared);
  assert.deepEqual(calls, [
    "intent:open:create_account",
    "createAccount:a@example.com",
    "intent:account:i3:acc-1",
    "createSignupUser:email:acc-1:new",
    "deleteAccount:acc-1",
    "intent:compensated:i3",
  ]);
});

test("userProviderAccount の auth の項目: 作る・消す・復元のパスワード・settle(身元の無い利用者は何もしない、失敗は 500)", async () => {
  const { item } = await import("@/domains/core/auth/plugs/userProviderAccount/providerAccount");
  const account = await item.create({ email: "a@example.com", password: "pw" });
  assert.deepEqual(account, { providerType: "email", providerUid: "acc-1", intentId: "i1" });
  await item.remove(account);
  // 相手のアカウントは身元の表から(受け口の入力の providerType・providerUid は読まない)
  state.accountSubject = null;
  assert.deepEqual(await item.setPassword({ userId: "u1", password: "pw" }), { intentId: null });
  state.accountSubject = "acc-1";
  const intent = await item.setPassword({ userId: "u1", password: "pw2" });
  // 作成でない意図・意図なしの settle は意図を閉じるだけ(身元は書かない: 自前の作り手は linkLocalAccount)
  await item.settle(intent, "u1", { label: "main-tx" } as never);
  await item.settle({ intentId: null }, "u1", { label: "main-tx" } as never);
  assert.deepEqual(calls, [
    "intent:open:create_account",
    "createAccount:a@example.com",
    "intent:account:i1:acc-1",
    "deleteAccount:acc-1",
    "intent:compensated:i1",
    "intent:open:set_password",
    "updateAccount:acc-1:pw2",
    "intent:done:i2:u1:main-tx",
  ]);
  // 作成の意図の settle は意図が作ったアカウントの身元を結ぶ
  calls.length = 0;
  await item.settle({ intentId: "i1" }, "u2", { label: "main-tx" } as never);
  assert.deepEqual(calls, ["intent:done:i1:u2:main-tx", `link:u2:${FIREBASE}:acc-1:main-tx`, "grant:login:idn-1"]);
  // 意図の無い settle は何もしない
  calls.length = 0;
  await item.settle({ intentId: null }, "u-demo", { label: "main-tx" } as never);
  assert.deepEqual(calls, []);
  // 自前の作り手: 自前の身元・login の許可・パスワードの資格を同じ取引で
  await item.linkLocalAccount({ userId: "u3", subject: "local-3", passwordHash: "hash-3" }, { label: "main-tx" } as never);
  assert.deepEqual(calls, ["link:u3:local:local-3:main-tx", "grant:login:idn-1", "credential:idn-1:hash-3:main-tx"]);
  calls.length = 0;
  state.createError = "exists";
  await assert.rejects(item.create({ email: "a@example.com", password: "pw" }), isStatus(409));
  state.createError = new Error("down");
  await assert.rejects(item.setPassword({ userId: "u1", password: "pw" }), isStatus(500));
  // 提供元に断られた意図は failed で閉じる
  assert.deepEqual(calls, ["intent:open:create_account", "createAccount:a@example.com", "intent:failed:i3", "intent:open:set_password", "updateAccount:acc-1:pw", "intent:failed:i4"]);
});

test("userProviderAccount の auth の項目: ログインの名前(メールはパスワードを持つアカウントだけ、身元の無い利用者は何もしない)", async () => {
  const { item } = await import("@/domains/core/auth/plugs/userProviderAccount/providerAccount");
  // Google でつないだ Firebase のアカウント: パスワードが無ければメールはログインの名前でない
  state.linkedProviders = [{ providerId: "google.com", uid: "g-1" }];
  state.hasPassword = false;
  assert.deepEqual(await item.setLoginEmail({ userId: "u1", email: "b@example.com" }), { intentId: null });
  state.hasPassword = true;
  state.accountSubject = null;
  assert.deepEqual(await item.setLoginPhone({ userId: "u1", phoneNumber: null }), { intentId: null });
  state.accountSubject = "acc-1";
  // Google がつながったままパスワードを足したアカウント: メールはログインの名前なので提供元へ書く
  assert.deepEqual(await item.setLoginEmail({ userId: "u1", email: "b@example.com" }), { intentId: "i1" });
  assert.deepEqual(calls, ["intent:open:set_login_email", "updateAccount:acc-1:undefined"]);
});
