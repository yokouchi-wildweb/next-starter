// src/domains/core/auth/services/server/identity/identityServices.test.ts
//
// 身元の公開の口(auth.identityServices)の検査(DB なし。user の書き手と身元の表は偽物)。
// - findByIdentity: 身元の表で引く / listByIssuer: 身元の表の user_id の絞りとページ
// - user の受け口 userProviderAccount の auth の項目: 自前の身元・login の許可・資格を呼び手の TX で
// - createWithIdentity: identity → 書き手 createSignupUser へ、同じ TX で身元の行と login の許可 /
//   account → prepareSignupAccount(取引の外: 同じメールは 409、ハッシュだけ)→ 行を書いた後の同じ TX で自前の身元・login の許可・資格
//   戻る人は持つ身元によらず自前の身元・資格を 1 つに・ロックを消す。失敗の数は確定の後
// 実行: pnpm test src/domains/core/auth/services/server/identity/identityServices.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

import { DomainError } from "@/lib/errors";
import * as realDrizzle from "@/lib/drizzle";

const calls: string[] = [];
const state = {
  found: null as Record<string, unknown> | null,
  insertError: null as unknown,
  lastSearch: null as Record<string, unknown> | null,
  lastCreate: null as Record<string, unknown> | null,
  isNewUser: true,
  /** 同じメールの自前のアカウントが在る */
  existing: false,
  /** 戻る人が持つ自前の身元の subject(null = 無い) */
  ownSubject: null as string | null,
  /** 書いた行の鍵を取れる(false = 居ない・論理削除のまま) */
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
mock.module("./findLocalUserByEmail", {
  namedExports: {
    findLocalUserByEmail: async (email: string) => {
      calls.push(`findLocal:${email}`);
      return state.existing ? { user: { id: "other" }, identity: { id: "idn-other" } } : null;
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

// 節目の TX は偽物(呼び手の tx をそのまま渡す)
mock.module("@/lib/drizzle", {
  namedExports: {
    ...realDrizzle,
    withAfterCommit: async (tx: unknown, fn: (tx: unknown) => Promise<unknown>) => fn(tx ?? { label: "lifecycle-tx" }),
    queueAfterCommit: (task: { run: () => unknown }) => void queued.push(task.run),
  },
});

let m: typeof import("./index");
before(async () => {
  m = await import("./index");
});

beforeEach(() => {
  calls.length = 0;
  state.found = null;
  state.insertError = null;
  state.lastSearch = null;
  state.lastCreate = null;
  state.isNewUser = true;
  state.existing = false;
  state.ownSubject = null;
  state.lockable = true;
  queued.length = 0;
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

const HASH = /^\$argon2id\$/;

test("createWithIdentity account: 用意はハッシュだけで何も書かず、行と同じ TX で自前の身元・login の許可・パスワードの資格", async () => {
  const { prepareSignupAccount } = await import("./createWithIdentity");
  const { verifyPassword } = await import("@/lib/passwordHash/server");
  const prepared = await prepareSignupAccount({ email: "a@example.com", password: "pw-123456" });
  assert.deepEqual(calls, ["findLocal:a@example.com"]);
  assert.match(prepared.hash, HASH);
  assert.equal(await verifyPassword("pw-123456", prepared.hash), true);

  calls.length = 0;
  const result = await m.createWithIdentity({ ...base, account: prepared, role: "user" });
  assert.equal(result.identity.issuer, "local");
  assert.deepEqual(calls, [
    "createSignupUser:new",
    "lockUser:new:lifecycle-tx",
    `link:new:local:${result.identity.subject}:lifecycle-tx`,
    "grant:login:idn-1",
    `credential:idn-1:${prepared.hash}:lifecycle-tx`,
  ]);
  assert.equal(state.lastCreate?.email, "a@example.com");
  assert.equal(state.lastCreate?.role, "user");
  assert.equal(queued.length, 0, "新しい人のログインの失敗の数には触らない");
});

test("prepareSignupAccount: 新しい人の同じメールは 409(何も書かない)", async () => {
  const { prepareSignupAccount } = await import("./createWithIdentity");
  state.existing = true;
  await assert.rejects(prepareSignupAccount({ email: "a@example.com", password: "pw-123456" }), isStatus(409));
  assert.deepEqual(calls, ["findLocal:a@example.com"]);
});

test("userProviderAccount の auth の項目: 自前の身元・login の許可・パスワードの資格を呼び手の TX で", async () => {
  const { item } = await import("@/domains/core/auth/plugs/userProviderAccount/providerAccount");
  await item.linkLocalAccount({ userId: "u3", subject: "local-3", passwordHash: "hash-3" }, { label: "main-tx" } as never);
  assert.deepEqual(calls, ["link:u3:local:local-3:main-tx", "grant:login:idn-1", "credential:idn-1:hash-3:main-tx"]);
});

test("戻る人: 自前の身元が在れば使い、無ければ(以前の土台・外部ログインだけ)1 つ作る。用意は何も読まず書かず、失敗の数は確定の後", async () => {
  const { prepareSignupAccount } = await import("./createWithIdentity");
  const { verifyPassword } = await import("@/lib/passwordHash/server");
  // 同じメールのアカウント = 本人の行。戻る人には当てない
  state.existing = true;
  for (const [label, ownSubject] of [["自前", "own-1"], ["自前の身元なし", null]] as const) {
    calls.length = 0;
    queued.length = 0;
    state.ownSubject = ownSubject;
    const prepared = await prepareSignupAccount({ email: "a@example.com", password: "pw-new-123", existingUserId: "u-old" });
    assert.deepEqual(calls, [], label);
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

test("行を書けない時: 資格に触らない", async () => {
  const { prepareSignupAccount } = await import("./createWithIdentity");
  const prepared = await prepareSignupAccount({ email: "a@example.com", password: "pw-new-123", existingUserId: "u-old" });
  state.insertError = new DomainError("この利用者は戻せません", { status: 409 });
  await assert.rejects(m.createWithIdentity({ ...base, account: prepared, existingUserId: "u-old" }), isStatus(409));
  assert.deepEqual(calls, ["createSignupUser:u-old"]);
  assert.equal(queued.length, 0);
});
