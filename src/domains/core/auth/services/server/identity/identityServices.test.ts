// src/domains/core/auth/services/server/identity/identityServices.test.ts
//
// 身元の公開の口(auth.identityServices)の検査(DB・提供元なし。user の書き手と口 auth は偽物)。
// - findByIdentity: 身元の表で引く / listByIssuer: 身元の表の user_id の絞りとページ
// - user の受け口 userProviderAccount の auth の項目: 作る(409 の写し)・消す・復元のパスワード(local は何もしない、失敗は 500)
// - createWithIdentity: identity → 書き手 createSignupUser へ、同じ TX で身元の行と login の許可 /
//   account → prepareSignupAccount(取引の外: 意図 → 口でアカウント。同じメールは 409)→ 行と身元(選んだ口の発行元)と意図を閉じる同じ TX /
//   戻る利用者が選んだ実装のアカウントを持てば作らずにパスワードを替える / discardSignupAccount は作ったアカウントを消す
// - 口 auth が local: 作る時は何も書かず(意図なし・口の createAccount を呼ばない)id とハッシュを返し、行と同じ TX で自前の身元・login の許可・資格。同じメールは 409
//   戻る人は持つ身元によらずハッシュだけを用意し、行を戻した後の同じ TX で自前の身元・資格を 1 つに・ロックを消す。失敗の数は確定の後
// 実行: pnpm test src/domains/core/auth/services/server/identity/identityServices.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { after, before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

import { DomainError } from "@/lib/errors";
import * as realDrizzle from "@/lib/drizzle";

const calls: string[] = [];
const state = {
  found: null as Record<string, unknown> | null,
  insertError: null as unknown,
  createError: null as unknown,
  lastSearch: null as Record<string, unknown> | null,
  lastCreate: null as Record<string, unknown> | null,
  isNewUser: true,
  /** users の行のメール(userService.findLoginNameValues の答え) */
  storedEmail: "a@example.com",
  /** 選んだ実装(Firebase)の身元の subject(providerAccountOf の元。null = 身元なし) */
  accountSubject: "acc-1" as string | null,
  /** 提供元のアカウントにつながる外部の提供元(空 = メールとパスワードのアカウント) */
  hasPassword: true,
  /** 選んだ実装の発行元(local の検査は "local") */
  issuer: "" as string,
  /** 口の findAccountByEmail が見つける(同じメールのアカウント) */
  existing: false,
  /** 戻る人が持つ自前の身元の subject(null = 無い) */
  ownSubject: null as string | null,
  /** 戻る人の行の鍵を取れる(false = 居ない・論理削除のまま) */
  lockable: true,
};
/** 確定の後に積んだ処理 */
const queued: Array<() => unknown> = [];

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
      return { id: "idn-1", user_id: input.userId, issuer: input.issuer, subject: input.subject };
    },
    ensureLoginGrant: async (identityId: string) => void calls.push(`grant:login:${identityId}`),
    upsertPasswordCredential: async (identityId: string, hash: string, tx: { label?: string }) =>
      void calls.push(`credential:${identityId}:${hash}:${tx?.label ?? "-"}`),
    userIdsWithIssuerSql: (issuer: string) => ({ issuer }),
    findIdentityOfUser: async (_userId: string, issuer: string) =>
      issuer === "local" && state.ownSubject
        ? { id: "idn-own", issuer, subject: state.ownSubject }
        : issuer === FIREBASE && state.accountSubject
          ? { id: "idn-acc", issuer, subject: state.accountSubject }
          : null,
    findPasswordCredential: async () => ({ hash: "old-hash" }),
    clearPasswordLockStateOfUser: async (userId: string, tx: { label?: string }) => void calls.push(`clearLock:${userId}:${tx?.label ?? "-"}`),
  },
});
mock.module("@/domains/core/user/services/server/finders/lockUserRow", {
  namedExports: {
    lockUserRow: async (userId: string, tx: { label?: string }) => {
      calls.push(`lockUser:${userId}:${tx?.label ?? "-"}`);
      return state.lockable;
    },
  },
});
mock.module("../loginLimit", { namedExports: { clearLoginFailures: async (email: string) => void calls.push(`clearFailures:${email}`) } });
mock.module("@/domains/core/user/services/server/finders/findIdentityUser", {
  namedExports: {
    findIdentityUser: async (userId: string) => (userId === "u-demo" ? { id: userId, isDemo: true } : { id: userId, isDemo: false }),
  },
});

mock.module("@/domains/core/user/services/server/userService", {
  namedExports: {
    userService: {
      findIdentityUser: async (userId: string) => {
        calls.push(`user:${userId}`);
        return state.found;
      },
      findLoginNameValues: async () => ({ role: "user", email: state.storedEmail }),
      search: async (params: Record<string, unknown>) => {
        state.lastSearch = params;
        return { results: [{ id: "u1" }], total: 1 };
      },
      createSignupUser: async (input: Record<string, unknown>) => {
        state.lastCreate = input;
        calls.push(`createSignupUser:${input.existingUserId ?? "new"}`);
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
mock.module("@/lib/drizzle", {
  namedExports: {
    ...realDrizzle,
    withAfterCommit: async (tx: unknown, fn: (tx: unknown) => Promise<unknown>) => fn(tx ?? { label: "lifecycle-tx" }),
    queueAfterCommit: (task: { run: () => unknown }) => void queued.push(task.run),
  },
});

const FIREBASE = "https://securetoken.google.com/demo-project";
let m: typeof import("./index");
/** 口の状態。選択表の値に依らないよう検査の間は firebase にし、local の検査は underLocal で差し替える */
let backend: { selected: string | null };
let selectedByTable: string | null;
before(async () => {
  m = await import("./index");
  const { setAuthAdapterOverride, AuthAccountExistsError, authBackendStatus } = await import("@/lib/authBackend/server");
  backend = authBackendStatus as { selected: string | null };
  selectedByTable = backend.selected;
  backend.selected = "firebase";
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
        accountIssuer: () => state.issuer || FIREBASE,
        findAccountByEmail: async (email: string) => {
          calls.push(`findAccountByEmail:${email}`);
          return state.existing ? { accountId: "other", email, disabled: false, hasPassword: true } : null;
        },
        getAccount: async (accountId: string) => ({ accountId, email: null, disabled: false, hasPassword: state.hasPassword }),
        updateAccount: async (accountId: string, input: { password?: string; email?: string }) => {
          calls.push(`updateAccount:${accountId}:${input.email && !input.password ? `email=${input.email}` : input.password}`);
          if (state.createError) throw state.createError;
        },
      }) as unknown as import("@/lib/authBackend/server").AuthOperations,
  });
});

after(async () => {
  const { setAuthAdapterOverride } = await import("@/lib/authBackend/server");
  setAuthAdapterOverride(null);
  backend.selected = selectedByTable;
});

beforeEach(() => {
  calls.length = 0;
  state.found = null;
  state.insertError = null;
  state.createError = null;
  state.lastSearch = null;
  state.lastCreate = null;
  state.isNewUser = true;
  state.storedEmail = "a@example.com";
  state.accountSubject = "acc-1";
  state.hasPassword = true;
  state.issuer = "";
  state.existing = false;
  state.ownSubject = null;
  state.lockable = true;
  queued.length = 0;
  intentSeq = 0;
  createdAccounts.clear();
  mock.method(console, "error", () => {});
});

const isStatus = (status: number) => (error: unknown) => error instanceof DomainError && error.status === status;


test("findByIdentity: 身元の表で引き、その利用者を返す。居なければ null", async () => {
  assert.equal(await m.findByIdentity({ issuer: "local", subject: "s1" }), null);
  assert.deepEqual(calls, ["identity:local:s1"]);
  state.found = { id: "u1" };
  assert.deepEqual(await m.findByIdentity({ issuer: "local", subject: "s1" }), { id: "u1" });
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

test("createWithIdentity identity: 外部の身元で書き手へ、同じ TX で身元の行と login の許可。戻りは同じ users.id", async () => {
  const result = await m.createWithIdentity({ ...base, identity: { issuer: LINE, subject: "U1" }, ip: "203.0.113.1" });
  assert.equal(result.isNewUser, true);
  assert.deepEqual(result.identity, { issuer: LINE, subject: "U1" });
  assert.deepEqual(calls, ["createSignupUser:new", `link:new:${LINE}:U1:lifecycle-tx`, "grant:login:idn-1"]);
  assert.deepEqual(state.lastCreate?.tx, { label: "lifecycle-tx" });
  assert.equal(state.lastCreate?.name, "たろう");
  assert.deepEqual(state.lastCreate?.signup, signup);
  assert.equal(state.lastCreate?.ip, "203.0.113.1");

  calls.length = 0;
  const back = await m.createWithIdentity({ ...base, identity: { issuer: "local", subject: "s-1" }, existingUserId: "u-old" });
  assert.equal(back.isRejoin, true);
  assert.deepEqual(calls, ["createSignupUser:u-old", "link:u-old:local:s-1:lifecycle-tx", "grant:login:idn-1"]);
});

test("createWithIdentity account: 取引の外で意図 → 口でアカウント、行と身元と意図を閉じるのは同じ TX", async () => {
  const { prepareSignupAccount } = await import("./createWithIdentity");
  const prepared = await prepareSignupAccount({ email: "a@example.com", password: "pw-123456" });
  await m.createWithIdentity({ ...base, account: prepared, role: "user" });
  assert.deepEqual(calls, [
    "intent:open:create_account",
    "createAccount:a@example.com",
    "intent:account:i1:acc-1",
    "createSignupUser:new",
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
    "createSignupUser:u-old",
    `link:u-old:${FIREBASE}:acc-1:lifecycle-tx`,
    "grant:login:idn-1",
    "intent:done:i1:u-old:lifecycle-tx",
  ]);
});

test("createWithIdentity account: Gmail の点違いで戻る人は、ログインの名前もパスワードより先に入力のアドレスへ。意図は 2 つとも同じ TX で閉じる", async () => {
  const { prepareSignupAccount } = await import("./createWithIdentity");
  state.storedEmail = "abc@gmail.com";
  const input = { email: "a.bc@gmail.com", password: "pw-new-123", existingUserId: "u-old" };
  const prepared = await prepareSignupAccount(input);
  await m.createWithIdentity({ ...base, email: input.email, account: prepared, existingUserId: "u-old" });
  assert.deepEqual(calls, [
    "intent:open:set_login_email",
    "updateAccount:acc-1:email=a.bc@gmail.com",
    "intent:open:set_password",
    "updateAccount:acc-1:pw-new-123",
    "createSignupUser:u-old",
    `link:u-old:${FIREBASE}:acc-1:lifecycle-tx`,
    "grant:login:idn-1",
    "intent:done:i1:u-old:lifecycle-tx",
    "intent:done:i2:u-old:lifecycle-tx",
  ]);
  assert.equal(state.lastCreate?.email, "a.bc@gmail.com");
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
    "createSignupUser:new",
    "deleteAccount:acc-1",
    "intent:compensated:i3",
  ]);
});

test("userProviderAccount の auth の項目: 作る・消す・復元のパスワード・settle(身元の無い利用者は何もしない、失敗は 500)", async () => {
  const { item } = await import("@/domains/core/auth/plugs/userProviderAccount/providerAccount");
  const account = await item.create({ email: "a@example.com", password: "pw" });
  assert.deepEqual(account, { accountId: "acc-1", intentId: "i1" });
  await item.remove(account);
  // 相手のアカウントは身元の表から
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
  state.hasPassword = false;
  assert.deepEqual(await item.setLoginEmail({ userId: "u1", email: "b@example.com" }), { intentId: null });
  state.hasPassword = true;
  state.accountSubject = null;
  assert.deepEqual(await item.setLoginEmail({ userId: "u1", email: "b@example.com" }), { intentId: null });
  state.accountSubject = "acc-1";
  // Google がつながったままパスワードを足したアカウント: メールはログインの名前なので提供元へ書く
  assert.deepEqual(await item.setLoginEmail({ userId: "u1", email: "b@example.com" }), { intentId: "i1" });
  assert.deepEqual(calls, ["intent:open:set_login_email", "updateAccount:acc-1:email=b@example.com"]);
});

/** 口 auth の選んだ実装を local にして fn を回す */
async function underLocal(fn: () => Promise<void>): Promise<void> {
  backend.selected = "local";
  state.issuer = "local";
  try {
    await fn();
  } finally {
    backend.selected = "firebase";
  }
}

const HASH = /^\$argon2id\$/;

test("口 auth が local の本登録(account の枝): 意図も口の createAccount も無く、行と同じ TX で自前の身元・login の許可・パスワードの資格", async () => {
  await underLocal(async () => {
    const { prepareSignupAccount } = await import("./createWithIdentity");
    const prepared = await prepareSignupAccount({ email: "a@example.com", password: "pw-123456" });
    assert.equal(prepared.kind, "created");
    if (prepared.kind !== "created") return;
    assert.equal(prepared.intentId, null);
    assert.match(prepared.localPasswordHash ?? "", HASH);
    const { verifyPassword } = await import("@/lib/passwordHash/server");
    assert.equal(await verifyPassword("pw-123456", prepared.localPasswordHash), true);
    await m.createWithIdentity({ ...base, account: prepared, role: "user" });
    assert.deepEqual(calls, [
      "findAccountByEmail:a@example.com",
      "createSignupUser:new",
      `link:new:local:${prepared.accountId}:lifecycle-tx`,
      "grant:login:idn-1",
      `credential:idn-1:${prepared.localPasswordHash}:lifecycle-tx`,
    ]);
    // 同じメールのアカウントが在れば 409(何も書かない)
    calls.length = 0;
    state.existing = true;
    await assert.rejects(prepareSignupAccount({ email: "a@example.com", password: "pw-123456" }), isStatus(409));
    assert.deepEqual(calls, ["findAccountByEmail:a@example.com"]);
  });
});

test("口 auth が local の管理画面の作成(userProviderAccount の項目): create は何も書かず、settle が同じ TX で自前の身元・login の許可・資格", async () => {
  await underLocal(async () => {
    const { item } = await import("@/domains/core/auth/plugs/userProviderAccount/providerAccount");
    const account = await item.create({ email: "b@example.com", password: "pw-123456" });
    assert.equal(account.intentId, null);
    assert.match(account.localPasswordHash ?? "", HASH);
    await item.settle(account, "u9", { label: "main-tx" } as never);
    assert.deepEqual(calls, [
      "findAccountByEmail:b@example.com",
      `link:u9:local:${account.accountId}:main-tx`,
      "grant:login:idn-1",
      `credential:idn-1:${account.localPasswordHash}:main-tx`,
    ]);
    calls.length = 0;
    state.existing = true;
    await assert.rejects(item.create({ email: "b@example.com", password: "pw-123456" }), isStatus(409));
  });
});

test("口 auth が local で戻る人: 自前の身元が在れば使い、以前の土台・外部ログインだけなら 1 つ作る。用意は何も読まず書かず、失敗の数は確定の後", async () => {
  await underLocal(async () => {
    const { prepareSignupAccount } = await import("./createWithIdentity");
    const { verifyPassword } = await import("@/lib/passwordHash/server");
    // 同じメールのアカウント = 本人の行。戻る人には当てない(前はここで 409)
    state.existing = true;
    for (const [label, ownSubject, accountSubject] of [["自前", "own-1", null], ["以前の土台", null, "acc-1"], ["外部ログインだけ", null, null]] as const) {
      calls.length = 0;
      queued.length = 0;
      Object.assign(state, { ownSubject, accountSubject });
      const prepared = await prepareSignupAccount({ email: "a@example.com", password: "pw-new-123", existingUserId: "u-old" });
      assert.deepEqual(calls, [], label);
      assert.ok(prepared.kind === "own", label);
      assert.equal(await verifyPassword("pw-new-123", prepared.hash), true);

      const result = await m.createWithIdentity({ ...base, account: prepared, existingUserId: "u-old" });
      assert.equal(result.identity.issuer, "local", label);
      if (ownSubject) assert.equal(result.identity.subject, ownSubject);
      const identityId = ownSubject ? "idn-own" : "idn-1";
      assert.deepEqual(
        calls,
        [
          "createSignupUser:u-old",
          "lockUser:u-old:lifecycle-tx",
          ...(ownSubject ? [] : [`link:u-old:local:${result.identity.subject}:lifecycle-tx`, "grant:login:idn-1"]),
          `credential:${identityId}:${prepared.hash}:lifecycle-tx`,
          "clearLock:u-old:lifecycle-tx",
        ],
        label,
      );
      assert.equal(queued.length, 1);
      await queued[0]();
      assert.equal(calls.at(-1), "clearFailures:a@example.com");
    }
  });
});

test("口 auth が local で戻る人の行を戻せない時: 資格に触らず、片づけも何もしない", async () => {
  await underLocal(async () => {
    const { prepareSignupAccount, discardSignupAccount } = await import("./createWithIdentity");
    const prepared = await prepareSignupAccount({ email: "a@example.com", password: "pw-new-123", existingUserId: "u-old" });
    state.insertError = new DomainError("この利用者は戻せません", { status: 409 });
    await assert.rejects(m.createWithIdentity({ ...base, account: prepared, existingUserId: "u-old" }), isStatus(409));
    await discardSignupAccount(prepared);
    assert.deepEqual(calls, ["createSignupUser:u-old"]);
    assert.equal(queued.length, 0);
  });
});
