// src/domains/core/auth/services/server/identity/identityServices.test.ts
//
// 身元の公開の口(auth.identityServices)と発行元の読み替えの検査(DB・提供元なし。user の書き手と口 auth は偽物)。
// - issuerReading: local / Firebase の iss / LINE の iss / 知らない発行元(500)、作るときの 1 つの provider_type(Firebase・local は断る)
// - findByIdentity: 並びで引き、秘匿カラムを null にする / listByIssuer: providerType in の絞りとページ
// - user の受け口 userProviderAccount の auth の項目: 作る(409 の写し)・消す・復元のパスワード(local は何もしない、失敗は 500)
// - createWithIdentity: identity → 読み替えた provider_type で書き手へ、新規なら同じ TX で身元の節目 linked / account → 口でアカウントを作り email の行、
//   同じメールは 409、行の作成が失敗したら作ったアカウントを消して元の誤りを返す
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
};

mock.module("@/domains/core/user/services/server/userService", {
  namedExports: {
    userService: {
      findByProviderUid: async (types: readonly string[], uid: string) => {
        calls.push(`find:${types.join("|")}:${uid}`);
        return state.found;
      },
      search: async (params: Record<string, unknown>) => {
        state.lastSearch = params;
        return { results: [{ id: "u1" }], total: 1 };
      },
      createIdentityUser: async (input: Record<string, unknown>) => {
        state.lastCreate = input;
        calls.push(`createIdentityUser:${input.providerType}:${input.providerUid}`);
        if (state.insertError) throw state.insertError;
        return { user: { id: "new" }, isNewUser: state.isNewUser, isRejoin: false };
      },
    },
  },
});

// 資格の操作の意図の表は偽物(積む・id を足す・閉じるを calls に残す)
let intentSeq = 0;
mock.module("@/domains/core/auth/services/server/credentials/intentStore", {
  namedExports: {
    describeIntentError: (error: unknown) => String(error),
    intentStore: {
      open: async (input: { operation: string }) => {
        intentSeq += 1;
        calls.push(`intent:open:${input.operation}`);
        return `i${intentSeq}`;
      },
      recordAccount: async (id: string, accountId: string) => void calls.push(`intent:account:${id}:${accountId}`),
      close: async (id: string, status: string, options: { userId?: string | null; tx?: { label?: string } } = {}) =>
        void calls.push(`intent:${status}:${id}${options.userId ? `:${options.userId}` : ""}${options.tx ? `:${options.tx.label ?? "tx"}` : ""}`),
      listStale: async () => [],
    },
  },
});

// 節目の TX は偽物(呼び手の tx をそのまま渡す)。身元の節目の一覧は linked を記録する項目 1 つ
mock.module("@/domains/core/user/services/server/lifecycle", {
  namedExports: {
    withUserLifecycleTransaction: async (tx: unknown, fn: (tx: unknown) => Promise<unknown>) => fn(tx ?? { label: "lifecycle-tx" }),
    queueAfterCommit: () => {},
  },
});
mock.module("@/domains/core/auth/extensions/identityLifecycle", {
  namedExports: {
    identityLifecycle: [
      {
        domain: "test",
        name: "recorder",
        requires: [],
        plug: {
          linked: {
            tx: async (event: { userId: string; issuer: string; subject: string }, tx: { label?: string }) => {
              calls.push(`linked:${event.userId}:${event.issuer}:${event.subject}:${tx.label ?? "-"}`);
            },
          },
        },
      },
    ],
  },
});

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
  intentSeq = 0;
  mock.method(console, "error", () => {});
});

const FIREBASE = "https://securetoken.google.com/demo-project";
const isStatus = (status: number) => (error: unknown) => error instanceof DomainError && error.status === status;

test("issuerReading: local / Firebase / LINE の並び、知らない発行元は 500", () => {
  assert.deepEqual(reading.providerTypesOfIssuer("local"), ["local"]);
  const firebase = reading.providerTypesOfIssuer(FIREBASE);
  assert.ok(firebase.includes("email") && firebase.includes("google.com") && firebase.includes("custom"));
  assert.ok(!firebase.includes("local") && !firebase.includes("line"));
  assert.deepEqual(reading.providerTypesOfIssuer("https://access.line.me"), ["line"]);
  assert.throws(() => reading.providerTypesOfIssuer("https://securetoken.google.com/"), isStatus(500));
  assert.throws(() => reading.providerTypesOfIssuer("https://example.com"), isStatus(500));
});

test("issuerReading: 作るときは 1 つに決まる発行元だけ(Firebase・local は 500)", () => {
  assert.equal(reading.providerTypeToCreate("https://access.line.me"), "line");
  assert.throws(() => reading.providerTypeToCreate(FIREBASE), isStatus(500));
  assert.throws(() => reading.providerTypeToCreate("local"), isStatus(500));
});

test("findByIdentity: 並びで引き、秘匿カラムを null にする。居なければ null", async () => {
  assert.equal(await m.findByIdentity({ issuer: "local", subject: "s1" }), null);
  assert.deepEqual(calls, ["find:local:s1"]);
  state.found = { id: "u1", localPassword: "hash" };
  assert.deepEqual(await m.findByIdentity({ issuer: "local", subject: "s1" }), { id: "u1", localPassword: null });
});

test("listByIssuer: providerType in の絞りと page・limit を渡す", async () => {
  const result = await m.listByIssuer("https://access.line.me", { page: 2, limit: 20 });
  assert.deepEqual(result, { results: [{ id: "u1" }], total: 1 });
  assert.equal(state.lastSearch?.page, 2);
  assert.equal(state.lastSearch?.limit, 20);
  assert.deepEqual(state.lastSearch?.where, { field: "providerType", op: "in", value: ["line"] });
});

test("createWithIdentity identity: 読み替えた provider_type で user の書き手へ(呼び手は providerType を渡さない)、新規は同じ TX で linked", async () => {
  const result = await m.createWithIdentity({ identity: { issuer: "https://access.line.me", subject: "U1" }, displayName: "たろう", ip: "203.0.113.1" });
  assert.equal(result.isNewUser, true);
  assert.deepEqual(calls, ["createIdentityUser:line:U1", "linked:new:https://access.line.me:U1:lifecycle-tx"]);
  assert.deepEqual(state.lastCreate?.tx, { label: "lifecycle-tx" });
  assert.equal(state.lastCreate?.displayName, "たろう");
  assert.equal(state.lastCreate?.ip, "203.0.113.1");
  await assert.rejects(m.createWithIdentity({ identity: { issuer: FIREBASE, subject: "x" }, displayName: null }), isStatus(500));

  // 既存(新規でない)は linked を走らせない
  calls.length = 0;
  state.isNewUser = false;
  await m.createWithIdentity({ identity: { issuer: "https://access.line.me", subject: "U1" }, displayName: null });
  assert.deepEqual(calls, ["createIdentityUser:line:U1"]);
});

test("createWithIdentity account: 意図 → 口でアカウントを作り → 行と同じ TX で意図を閉じる(選んだ実装の provider_type と email の行)", async () => {
  await m.createWithIdentity({ account: { email: "a@example.com", password: "pw-123456" }, displayName: "A", role: "user" });
  assert.deepEqual(calls, [
    "intent:open:create_account",
    "createAccount:a@example.com",
    "intent:account:i1:acc-1",
    "createIdentityUser:email:acc-1",
    "intent:done:i1:new:lifecycle-tx",
  ]);
  assert.equal(state.lastCreate?.email, "a@example.com");
  assert.equal(state.lastCreate?.role, "user");
});

test("createWithIdentity account: 同じメールは 409、ほかの提供元の誤りはそのまま、行の失敗は作ったアカウントを消す", async () => {
  state.createError = "exists";
  await assert.rejects(m.createWithIdentity({ account: { email: "a@example.com", password: "pw" }, displayName: null }), isStatus(409));
  state.createError = new Error("provider down");
  await assert.rejects(m.createWithIdentity({ account: { email: "a@example.com", password: "pw" }, displayName: null }), /provider down/);
  state.createError = null;
  calls.length = 0;
  state.insertError = new Error("insert failed");
  await assert.rejects(m.createWithIdentity({ account: { email: "a@example.com", password: "pw" }, displayName: null }), /insert failed/);
  assert.deepEqual(calls, [
    "intent:open:create_account",
    "createAccount:a@example.com",
    "intent:account:i3:acc-1",
    "createIdentityUser:email:acc-1",
    "deleteAccount:acc-1",
    "intent:compensated:i3",
  ]);
});

test("userProviderAccount の auth の項目: 作る・消す・復元のパスワード・settle(local は何もしない、失敗は 500)", async () => {
  const { item } = await import("@/domains/core/auth/plugs/userProviderAccount/providerAccount");
  const account = await item.create({ email: "a@example.com", password: "pw" });
  assert.deepEqual(account, { providerType: "email", providerUid: "acc-1", intentId: "i1" });
  await item.remove(account);
  assert.deepEqual(await item.setPassword({ providerType: "local", providerUid: "l-1", userId: "u1", password: "pw" }), { intentId: null });
  const intent = await item.setPassword({ providerType: "email", providerUid: "acc-1", userId: "u1", password: "pw2" });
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
  calls.length = 0;
  state.createError = "exists";
  await assert.rejects(item.create({ email: "a@example.com", password: "pw" }), isStatus(409));
  state.createError = new Error("down");
  await assert.rejects(item.setPassword({ providerType: "email", providerUid: "acc-1", userId: "u1", password: "pw" }), isStatus(500));
  // 提供元に断られた意図は failed で閉じる
  assert.deepEqual(calls, ["intent:open:create_account", "createAccount:a@example.com", "intent:failed:i3", "intent:open:set_password", "updateAccount:acc-1:pw", "intent:failed:i4"]);
});

test("userProviderAccount の auth の項目: ログインの名前(メールはメールとパスワードの行だけ、提供元が持たない行は何もしない)", async () => {
  const { item } = await import("@/domains/core/auth/plugs/userProviderAccount/providerAccount");
  assert.deepEqual(await item.setLoginEmail({ providerType: "google.com", providerUid: "g-1", userId: "u1", email: "b@example.com" }), { intentId: null });
  assert.deepEqual(await item.setLoginPhone({ providerType: "local", providerUid: "l-1", userId: "u1", phoneNumber: null }), { intentId: null });
  assert.deepEqual(await item.setLoginEmail({ providerType: "email", providerUid: "acc-1", userId: "u1", email: "b@example.com" }), { intentId: "i1" });
  assert.deepEqual(calls, ["intent:open:set_login_email", "updateAccount:acc-1:undefined"]);
});
