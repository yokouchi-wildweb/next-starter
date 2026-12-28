// src/domains/core/auth/services/server/connections/connections.test.ts
//
// 提供元のログイン・つなぐ・解く(completeConnectionLogin・addConnectionUses・removeConnection、つながりは提供元ごとに 1 つ D146)の検査
// (DB・提供元なし。身元の表の口 store・身元の口・セッション・送り箱・監査・連絡は偽物)。
// - ログイン: 居る身元はそのまま(認証の時刻と情報の入れ物、休会中は /reactivate)、頼んだ用途の足りない分を足す / login の許可が無い = no_login_grant /
//   居ない身元・入口 signup の退会者は作らず登録の券を開いて本登録フォームの道(メールが無い email_required・
//   本登録済みのメール already_registered と手段のクエリ(身元は入口 login の券に残す)・退会者 refuse = withdrawn)/
//   入口 login の退会者の身元 = account_unavailable(券もセッションも無し、D124)/ 管理者が削除した利用者の身元・メール = email_unavailable(D122)
// - つなぐ: 頼んだ用途を全部(在る許可は上書きだけ)/ 別の利用者の身元は held_by_other / 上限 limit_reached / 許可・鍵(用途の枠だけ)・情報・granted・監査 /
//   login を足したら知らせ
// - 解く: 他人の身元・許可の無い身元は 404 / 最後のログインの方法は 409 / 許可を全部外し removed・鍵の取り消しを積む・空の身元を消す
// 実行: pnpm test src/domains/core/auth/services/server/connections/connections.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

import type { ConnectionProvider, ConnectionProviderRegistry } from "@/lib/authBackend/server";
import { DomainError } from "@/lib/errors";

const calls: string[] = [];
const TX = { label: "tx" };

type Identity = { id: string; user_id: string; issuer: string; subject: string };
const db = {
  identities: [] as Identity[],
  grants: [] as Array<{ identity_id: string; use: string }>,
  keyIdsToMark: [] as string[],
};
const state = {
  user: null as Record<string, unknown> | null,
  /** 登録の相手の判断が投げる物(null = 通す) */
  targetError: null as unknown,
  bindError: null as unknown,
  requiresReactivation: false,
  isNewUser: true,
};
const config = {
  withdrawn: "rejoin",
  signup: { afterVerificationPath: "/signup/register" },
  connections: { idp: { notify: { enabled: true, info: ["name"] }, api: { enabled: true } } } as Record<string, Record<string, { enabled: boolean; info?: string[] }>>,
};

class FakeLoginGrantMissingError extends DomainError {
  constructor() {
    super("no grant", { status: 403 });
  }
}

const find = (key: { issuer: string; subject: string }) => db.identities.find((i) => i.issuer === key.issuer && i.subject === key.subject) ?? null;

// 切り替えを待つ守り(D103)は済んだものとする(守りの検査は identity/switchGate.test.ts)
mock.module("../identity/switchGate", {
  namedExports: { assertSwitchDone: async () => {}, isSwitchDone: async () => true, AuthSwitchPendingError: class extends Error {} },
});
mock.module("../../../config", { namedExports: { authConfig: config } });
mock.module("@/lib/drizzle", { namedExports: { db: { transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(TX) } } });
mock.module("../identity", {
  namedExports: {
    bindVerifiedIdentity: async (verified: { authTime: number | null }) => {
      calls.push(`bind:${verified.authTime}`);
      if (state.bindError) throw state.bindError;
      return state.user ? { user: state.user } : null;
    },
  },
});
mock.module("../identity/bindVerifiedIdentity", { namedExports: { LoginGrantMissingError: FakeLoginGrantMissingError } });
mock.module("../identity/findByIdentity", {
  namedExports: {
    findIdentityWithUser: async (key: { issuer: string; subject: string }) => {
      const row = find(key);
      return row && state.user ? { user: state.user, identityId: row.id } : null;
    },
  },
});
class FakeAlreadyRegisteredError extends DomainError {
  constructor(details: unknown) {
    super("registered", { status: 409, code: "already_registered", details });
  }
}
class FakeWithdrawnRefusedError extends DomainError {}
class FakeEmailUnavailableError extends DomainError {}
mock.module("../signup/errors", { namedExports: { AlreadyRegisteredError: FakeAlreadyRegisteredError } });
mock.module("../signup/withdrawn", {
  namedExports: {
    WithdrawnRefusedError: FakeWithdrawnRefusedError,
    EmailUnavailableError: FakeEmailUnavailableError,
    assertWithdrawnMayReturn: () => {
      if (config.withdrawn === "refuse") throw new FakeWithdrawnRefusedError("refused", { status: 403 });
    },
  },
});
mock.module("../signup/bound", {
  namedExports: {
    resolveSignupTarget: async (input: { email: string }) => {
      calls.push(`target:${input.email}`);
      if (state.targetError) throw state.targetError;
      return { kind: "new" };
    },
  },
});
mock.module("../registrationTicket", {
  namedExports: {
    openTicket: async (content: {
      email: string;
      entry: string;
      identity: { subject: string; received: Record<string, unknown>; uses?: string[]; keys?: Array<{ accessToken: string }> };
      destination: string;
    }) => {
      calls.push(`ticket:${content.email}:${content.entry}:${content.identity.subject}:${content.identity.received.name}:${content.destination}`);
      calls.push(`ticketUses:${(content.identity.uses ?? []).join(",")}:${(content.identity.keys ?? []).map((key) => key.accessToken).join(",")}`);
      return { token: "tkt", ticket: { expiresAt: new Date("2030-01-01T00:00:00Z") } };
    },
    setTicketCookie: (_cookies: unknown, token: string) => void calls.push(`cookie:${token}`),
  },
});
mock.module("../session/establishSession", {
  namedExports: {
    establishSession: async () => {
      calls.push("session");
      return { requiresReactivation: state.requiresReactivation };
    },
  },
});
mock.module("../outboxScope", {
  namedExports: {
    runWithOutbox: async (fn: (scope: { tx: unknown; enqueue: (input: { kind: string; payload: { keyId: string } }) => Promise<unknown> }) => Promise<unknown>) =>
      fn({
        tx: TX,
        enqueue: async (input) => {
          calls.push(`enqueue:${input.kind}:${input.payload.keyId}`);
          return { id: "o1", duplicate: false };
        },
      }),
  },
});
mock.module("@/domains/core/auditLog/services/server", {
  namedExports: { auditLogger: { record: async (input: { action: string }) => void calls.push(`audit:${input.action}`) } },
});
mock.module("@/domains/core/messaging/services/server", {
  namedExports: {
    messagingService: { sendMessage: async (message: { key: string }) => void calls.push(`message:${message.key}`) },
  },
});
mock.module("@/domains/core/user/services/server/userService", {
  namedExports: { userService: { findIdentityUser: async () => ({ id: "u1", email: "a@example.com" }) } },
});

const granted: string[] = [];
const removed: string[] = [];
const makeUseItem = (name: string, extra: Record<string, unknown> = {}) => ({
  name,
  infoAsked: ["name"],
  keyStorage: "none" as const,
  granted: async (ctx: { userId: string; received: Record<string, unknown>; setProviderState(state: Record<string, unknown>): Promise<void> }) => {
    granted.push(`${name}:${ctx.userId}`);
    // 届いた情報を種に提供元の状態を書ける(notify の友だちの状態の形)
    if ("line:friend" in ctx.received) await ctx.setProviderState({ friend: ctx.received["line:friend"] });
  },
  removed: async (ctx: { userId: string }, reason: string) => void removed.push(`${name}:${ctx.userId}:${reason}`),
  ...extra,
});
const USES = {
  login: makeUseItem("login"),
  notify: makeUseItem("notify", { perPersonLimit: 1 }),
  api: makeUseItem("api", { keyStorage: ["oauth2"], infoAsked: ["name", "preferred_username"] }),
};
mock.module("@/featureGate", { namedExports: { gate: { plugs: (list: unknown[]) => list } } });
mock.module("../../../extensions/connectionUses", {
  namedExports: { connectionUses: Object.values(USES).map((plug) => ({ domain: "test", name: plug.name, requires: [], plug })) },
});

mock.module("./store", {
  namedExports: {
    LOGIN_USE: "login",
    IdentityHeldByOtherUserError: class extends Error {},
    findIdentity: async (key: { issuer: string; subject: string }) => find(key),
    sealConnectionKeys: (keys: Array<{ slot: string; accessToken: string }>) => keys.map((key) => ({ ...key, accessToken: `sealed:${key.accessToken}` })),
    findIdentityById: async (id: string) => db.identities.find((i) => i.id === id) ?? null,
    findGrant: async (identityId: string, use: string) => db.grants.find((g) => g.identity_id === identityId && g.use === use) ?? null,
    countUseGrantsOfUser: async (userId: string, use: string) =>
      db.grants.filter((g) => g.use === use && db.identities.find((i) => i.id === g.identity_id)?.user_id === userId).length,
    linkIdentity: async (input: { userId: string; issuer: string; subject: string }) => {
      const existing = find(input);
      if (existing) return existing;
      const row = { id: `idn-${db.identities.length + 1}`, user_id: input.userId, issuer: input.issuer, subject: input.subject };
      db.identities.push(row);
      calls.push(`link:${row.id}`);
      return row;
    },
    upsertGrant: async (input: { identityId: string; use: string; scope: unknown }) => {
      const exists = db.grants.some((g) => g.identity_id === input.identityId && g.use === input.use);
      if (!exists) db.grants.push({ identity_id: input.identityId, use: input.use });
      calls.push(`grant:${input.identityId}:${input.use}:${JSON.stringify(input.scope)}`);
      return { created: !exists };
    },
    writeKeys: async (identityId: string, keys: Array<{ slot: string }>, slots: string[]) =>
      void calls.push(`keys:${identityId}:${keys.filter((k) => slots.includes(k.slot)).map((k) => k.slot).join(",")}`),
    writeInfos: async (identityId: string, received: Record<string, unknown>, items: string[]) =>
      void calls.push(`infos:${identityId}:${items.filter((item) => item in received).join(",")}`),
    touchAuthenticated: async (identityId: string, use: string) => void calls.push(`touch:${identityId}:${use}`),
    setGrantProviderState: async (identityId: string, use: string, state: Record<string, unknown>) => {
      calls.push(`state:${identityId}:${use}:${JSON.stringify(state)}`);
      return true;
    },
    deleteGrant: async (identityId: string, use: string) => {
      db.grants = db.grants.filter((g) => !(g.identity_id === identityId && g.use === use));
      calls.push(`deleteGrant:${identityId}:${use}`);
      return true;
    },
    listGrantsOfIdentity: async (identityId: string) => db.grants.filter((g) => g.identity_id === identityId),
    listIdentitiesOfUser: async (userId: string) => db.identities.filter((i) => i.user_id === userId),
    listGrantsOfUser: async (userId: string) =>
      db.grants
        .filter((g) => db.identities.find((i) => i.id === g.identity_id)?.user_id === userId)
        .map((g) => ({ ...g, ...(db.identities.find((i) => i.id === g.identity_id) as { issuer: string; subject: string }) })),
    loginIdentityIdsOfUser: async (userId: string) =>
      db.identities.filter((i) => i.user_id === userId && db.grants.some((g) => g.identity_id === i.id && g.use === "login")).map((i) => i.id),
    deleteInfosExcept: async (identityId: string, keep: string[]) => void calls.push(`keepInfos:${identityId}:${[...keep].sort().join(",")}`),
    markKeysUnusableExcept: async (identityId: string, keep: string[]) => {
      calls.push(`keepSlots:${identityId}:${keep.join(",")}`);
      return db.keyIdsToMark;
    },
    deleteIdentityIfEmpty: async (identityId: string) => {
      calls.push(`deleteIdentity:${identityId}`);
      return true;
    },
  },
});

let login: typeof import("./login");
let addUse: typeof import("./addUse");
let removeUse: typeof import("./removeUse");
let withdraw: typeof import("./withdraw");
let FlowError: typeof import("./flow/errors").ConnectionFlowError;
before(async () => {
  login = await import("./login");
  addUse = await import("./addUse");
  removeUse = await import("./removeUse");
  withdraw = await import("./withdraw");
  FlowError = (await import("./flow/errors")).ConnectionFlowError;
});

beforeEach(() => {
  calls.length = 0;
  granted.length = 0;
  removed.length = 0;
  db.identities = [];
  db.grants = [];
  db.keyIdsToMark = [];
  state.user = null;
  state.targetError = null;
  state.bindError = null;
  state.requiresReactivation = false;
  state.isNewUser = true;
  config.withdrawn = "rejoin";
});

const provider = { name: "idp", issuer: "https://idp.example", label: "IdP" } as unknown as ConnectionProvider;
const verified = (overrides: Record<string, unknown> = {}) =>
  ({
    issuer: "https://idp.example",
    subject: "S1",
    email: null,
    emailVerified: false,
    displayName: "たろう",
    authTime: null,
    received: { name: "たろう", preferred_username: "taro" },
    grantedScopes: ["a", "b"],
    keys: [{ slot: "oauth2", accessToken: "at", refreshToken: null, expiresAt: null }, { slot: "other", accessToken: "x", refreshToken: null, expiresAt: null }],
    ...overrides,
  }) as never;
const pairOf = (use: keyof typeof USES, info: string[] = ["name"]) => ({ provider: "idp", use, request: { scopes: [] }, builtBy: "provider", info, useItem: USES[use] }) as never;
const cookies = {} as never;
const loginInput = (overrides: Record<string, unknown> = {}) => ({
  provider,
  pairs: [pairOf("login")],
  verified: verified(),
  exchangedAt: 1700000000,
  redirectAfter: "/mypage",
  intent: "login" as const,
  responseCookies: cookies,
  providers: [provider],
  ...overrides,
});
const flowCode = (code: string) => (error: unknown) => error instanceof FlowError && error.code === code;

test("ログイン: 居る身元はそのまま結んで、最後の認証の時刻と情報、認証時刻なしは交換の時刻", async () => {
  db.identities.push({ id: "idn-1", user_id: "u1", issuer: "https://idp.example", subject: "S1" });
  db.grants.push({ identity_id: "idn-1", use: "login" });
  state.user = { id: "u1", status: "active" };
  assert.equal(await login.completeConnectionLogin(loginInput()), "/mypage");
  assert.deepEqual(calls, ["bind:1700000000", 'grant:idn-1:login:["a","b"]', "touch:idn-1:login", "infos:idn-1:name", "session"]);
  assert.deepEqual(granted, []);
  state.requiresReactivation = true;
  assert.equal(await login.completeConnectionLogin(loginInput()), "/reactivate");
});

test("ログイン: 居ない身元は作らず、登録の券(正規化したメール・入口 signup・身元と表示名・行き先)を開いて本登録フォームへ", async () => {
  assert.equal(await login.completeConnectionLogin(loginInput({ verified: verified({ email: " Taro@Example.com " }) })), "/signup/register");
  assert.deepEqual(calls, ["target:taro@example.com", "ticket:taro@example.com:signup:S1:たろう:/mypage", "ticketUses:login:sealed:at,sealed:x", "cookie:tkt"]);
  assert.deepEqual(granted, []);
});

test("ログイン: 1 回の許可で頼んだ用途(login + notify)。居る人には足りない notify を足し、新しい身元の券は頼んだ用途と封じた鍵を運ぶ(D149)", async () => {
  db.identities.push({ id: "idn-1", user_id: "u1", issuer: "https://idp.example", subject: "S1" });
  db.grants.push({ identity_id: "idn-1", use: "login" });
  state.user = { id: "u1", status: "active" };
  await login.completeConnectionLogin(loginInput({ pairs: [pairOf("login"), pairOf("notify")] }));
  assert.deepEqual(granted, ["notify:u1"]);
  assert.ok(calls.includes("audit:auth.connection.granted"));
  calls.length = 0;
  db.identities = [];
  db.grants = [];
  state.user = null;
  await login.completeConnectionLogin(loginInput({ pairs: [pairOf("login"), pairOf("notify")], verified: verified({ email: "n@example.com" }) }));
  assert.ok(calls.includes("ticketUses:login,notify:sealed:at,sealed:x"));
});

test("ログイン: 頼んだ用途に login が無い組(閉じた)は not_available", async () => {
  await assert.rejects(login.completeConnectionLogin(loginInput({ pairs: [pairOf("notify")] })), flowCode("not_available"));
});

test("ログインの断り: メールが無い email_required・本登録済み already_registered(手段のクエリ)・login の許可なし no_login_grant・退会 refuse", async () => {
  await assert.rejects(login.completeConnectionLogin(loginInput()), flowCode("email_required"));
  state.targetError = new FakeAlreadyRegisteredError({ means: "providers", providers: [{ name: "line", label: "LINE" }] });
  await assert.rejects(
    login.completeConnectionLogin(loginInput({ verified: verified({ email: "a@example.com" }) })),
    (error: unknown) => error instanceof FlowError && error.code === "already_registered" && error.params.means === "providers" && error.params.provider === "line",
  );
  // 本登録済みでも提供元の身元を券(入口 login)に残す: ログインの後に claim-ticket が結ぶ(D91 (c))
  assert.ok(calls.some((call) => call.startsWith("ticket:a@example.com:login:S1:")));
  assert.ok(calls.includes("cookie:tkt"));
  state.targetError = null;
  db.identities.push({ id: "idn-1", user_id: "u1", issuer: "https://idp.example", subject: "S1" });
  state.user = { id: "u1", status: "active" };
  state.bindError = new FakeLoginGrantMissingError();
  await assert.rejects(login.completeConnectionLogin(loginInput()), flowCode("no_login_grant"));
  state.bindError = null;
  state.user = { id: "u1", status: "withdrawn" };
  config.withdrawn = "refuse";
  await assert.rejects(login.completeConnectionLogin(loginInput({ intent: "signup" })), flowCode("withdrawn"));
  config.withdrawn = "rejoin";
  assert.equal(await login.completeConnectionLogin(loginInput({ intent: "signup", verified: verified({ email: "a@example.com" }) })), "/signup/register");
  assert.ok(!calls.includes("session"));
});

test("ログインの入口の退会者の身元は account_unavailable(値 rejoin でも、券もセッションも出さない、D124)", async () => {
  db.identities.push({ id: "idn-1", user_id: "u1", issuer: "https://idp.example", subject: "S1" });
  state.user = { id: "u1", status: "withdrawn" };
  for (const value of ["rejoin", "refuse"]) {
    config.withdrawn = value;
    await assert.rejects(login.completeConnectionLogin(loginInput({ verified: verified({ email: "a@example.com" }) })), flowCode("account_unavailable"));
  }
  config.withdrawn = "rejoin";
  assert.ok(!calls.some((call) => call === "session" || call.startsWith("ticket:") || call.startsWith("cookie:")));
});

test("管理者が削除した利用者: 身元に戻れば email_unavailable、新しい身元のメールがその人の物でも email_unavailable(D122、券なし)", async () => {
  db.identities.push({ id: "idn-1", user_id: "u1", issuer: "https://idp.example", subject: "S1" });
  state.user = { id: "u1", status: "active", deletedAt: new Date("2026-12-01T00:00:00Z") };
  for (const intent of ["login", "signup"]) {
    await assert.rejects(login.completeConnectionLogin(loginInput({ intent })), flowCode("email_unavailable"));
  }
  db.identities.length = 0;
  state.user = null;
  state.targetError = new FakeEmailUnavailableError("unavailable", { status: 403, code: "email_unavailable" });
  await assert.rejects(
    login.completeConnectionLogin(loginInput({ intent: "signup", verified: verified({ email: "deleted@example.com" }) })),
    flowCode("email_unavailable"),
  );
  assert.ok(!calls.some((call) => call === "session" || call.startsWith("ticket:")));
});

test("つなぐ: 新しい身元に頼んだ用途の許可・用途の枠の鍵だけ・情報(用途の和)・最終使用、新しい許可ごとに granted と監査。2 回目は上書きで granted なし", async () => {
  const result = await addUse.addConnectionUses({ userId: "u1", provider, pairs: [pairOf("api", ["name", "preferred_username"])], verified: verified() });
  assert.deepEqual(result, { created: ["api"] });
  assert.deepEqual(calls, ["link:idn-1", 'grant:idn-1:api:["a","b"]', "touch:idn-1:api", "keys:idn-1:oauth2", "infos:idn-1:name,preferred_username", "audit:auth.connection.granted"]);
  assert.deepEqual(granted, ["api:u1"]);
  calls.length = 0;
  granted.length = 0;
  assert.deepEqual(await addUse.addConnectionUses({ userId: "u1", provider, pairs: [pairOf("api")], verified: verified() }), { created: [] });
  assert.deepEqual(granted, []);
  assert.ok(!calls.includes("audit:auth.connection.granted"));
});

test("つなぐ: 全部(login + notify + api)を 1 回で。在る login は上書きだけで、足りない分だけ granted", async () => {
  const all = [pairOf("login"), pairOf("notify"), pairOf("api")];
  assert.deepEqual((await addUse.addConnectionUses({ userId: "u1", provider, pairs: all, verified: verified() })).created, ["login", "notify", "api"]);
  assert.deepEqual(granted, ["login:u1", "notify:u1", "api:u1"]);
  granted.length = 0;
  db.grants = db.grants.filter((grant) => grant.use !== "api");
  assert.deepEqual((await addUse.addConnectionUses({ userId: "u1", provider, pairs: all, verified: verified() })).created, ["api"]);
  assert.deepEqual(granted, ["api:u1"]);
});

test("つなぐ: granted の文脈は届いた情報と、その許可の提供元の状態を書く口を持つ(同じ取引)", async () => {
  await addUse.addConnectionUses({
    userId: "u1",
    provider,
    pairs: [pairOf("api")],
    verified: verified({ received: { name: "たろう", "line:friend": true } }),
  });
  assert.ok(calls.includes('state:idn-1:api:{"friend":true}'));
});

test("つなぐの断り: 別の利用者の身元 held_by_other、1 人の上限 limit_reached(同じ身元の上書きは通す)", async () => {
  db.identities.push({ id: "idn-9", user_id: "u-other", issuer: "https://idp.example", subject: "S1" });
  await assert.rejects(addUse.addConnectionUses({ userId: "u1", provider, pairs: [pairOf("notify")], verified: verified() }), flowCode("held_by_other"));
  db.identities = [{ id: "idn-1", user_id: "u1", issuer: "https://idp.example", subject: "S0" }];
  db.grants = [{ identity_id: "idn-1", use: "notify" }];
  await assert.rejects(addUse.addConnectionUses({ userId: "u1", provider, pairs: [pairOf("notify")], verified: verified() }), flowCode("limit_reached"));
  assert.deepEqual(await addUse.addConnectionUses({ userId: "u1", provider, pairs: [pairOf("notify")], verified: verified({ subject: "S0" }) }), { created: [] });
});

test("つなぐ: login を新しく足したら知らせを送る", async () => {
  db.identities.push({ id: "idn-1", user_id: "u1", issuer: "https://local", subject: "x" });
  await addUse.addConnectionUses({ userId: "u1", provider, pairs: [pairOf("login")], verified: verified() });
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(calls.includes("message:auth.loginAdded"));
});

const registry = { findByIssuer: (issuer: string) => (issuer === "https://idp.example" ? { name: "idp" } : null) } as unknown as ConnectionProviderRegistry;

test("解く: 他人の身元・許可の無い身元は 404、最後のログインの方法は 409(ほかの login の身元があれば解ける)", async () => {
  db.identities = [{ id: "idn-1", user_id: "u1", issuer: "https://idp.example", subject: "S1" }];
  const base = { identityId: "idn-1", reason: "user" as const, providers: registry };
  await assert.rejects(removeUse.removeConnection({ ...base, userId: "u1" }), (e: unknown) => e instanceof DomainError && e.status === 404);
  db.grants = [{ identity_id: "idn-1", use: "login" }, { identity_id: "idn-1", use: "notify" }];
  await assert.rejects(removeUse.removeConnection({ ...base, userId: "u2" }), (e: unknown) => e instanceof DomainError && e.status === 404);
  await assert.rejects(removeUse.removeConnection({ ...base, userId: "u1" }), (e: unknown) => e instanceof DomainError && e.status === 409);
  assert.deepEqual(removed, [], "断ったら何も外さない");
  db.identities.push({ id: "idn-2", user_id: "u1", issuer: "local", subject: "l1" });
  db.grants.push({ identity_id: "idn-2", use: "login" });
  await removeUse.removeConnection({ ...base, userId: "u1" });
  assert.deepEqual(removed, ["login:u1:user", "notify:u1:user"]);
  assert.deepEqual(db.grants, [{ identity_id: "idn-2", use: "login" }]);
});

test("解く: 許可を全部外し removed・鍵の取り消しを積む。鍵を待つ身元は残し、鍵が無ければ空の身元を消す", async () => {
  db.identities = [{ id: "idn-1", user_id: "u1", issuer: "https://idp.example", subject: "S1" }];
  db.grants = [{ identity_id: "idn-1", use: "api" }, { identity_id: "idn-1", use: "notify" }];
  db.keyIdsToMark = ["key-1"];
  await removeUse.removeConnection({ userId: "u1", identityId: "idn-1", reason: "user", providers: registry });
  assert.deepEqual(removed, ["api:u1:user", "notify:u1:user"]);
  assert.equal(calls[0], "deleteGrant:idn-1:api");
  assert.ok(calls.some((line) => line.startsWith("enqueue:auth.revokeProviderKey:key-1")));
  assert.ok(!calls.includes("deleteIdentity:idn-1"), "鍵の取り消しを待つ身元は取り消しの処理が消す");
  assert.equal(calls.filter((line) => line === "audit:auth.connection.removed").length, 2);

  calls.length = 0;
  db.keyIdsToMark = [];
  db.grants = [{ identity_id: "idn-1", use: "notify" }];
  await removeUse.removeConnection({ userId: "u1", identityId: "idn-1", reason: "user", providers: registry });
  assert.ok(calls.includes("deleteIdentity:idn-1"));
});

test("退会(D63 (7)): login 以外の許可を理由 withdrawn で外し、鍵の取り消しを積み、login の許可は残す", async () => {
  db.identities = [
    { id: "idn-1", user_id: "u1", issuer: "https://idp.example", subject: "S1" },
    { id: "idn-2", user_id: "u1", issuer: "https://x.example", subject: "X1" },
  ];
  db.grants = [
    { identity_id: "idn-1", use: "login" },
    { identity_id: "idn-1", use: "notify" },
    { identity_id: "idn-2", use: "api" },
  ];
  db.keyIdsToMark = [];
  const enqueued: string[] = [];
  const count = await withdraw.withdrawConnections("u1", {} as never, async (input) => void enqueued.push(input.kind));
  assert.equal(count, 2);
  assert.deepEqual(removed.sort(), ["api:u1:withdrawn", "notify:u1:withdrawn"]);
  assert.deepEqual(db.grants, [{ identity_id: "idn-1", use: "login" }]);
  assert.ok(calls.includes("deleteIdentity:idn-2"), "login の許可を持たない身元は消す");
  assert.ok(calls.filter((line) => line === "audit:auth.connection.removed").length === 2);
});

test("退会: 使えなくした鍵は送り箱で取り消す(身元は取り消しの処理が消す)", async () => {
  db.identities = [{ id: "idn-2", user_id: "u1", issuer: "https://x.example", subject: "X1" }];
  db.grants = [{ identity_id: "idn-2", use: "api" }];
  db.keyIdsToMark = ["key-9"];
  const enqueued: string[] = [];
  await withdraw.withdrawConnections("u1", {} as never, async (input) => void enqueued.push(`${input.kind}:${String(input.payload.keyId)}`));
  assert.deepEqual(enqueued, ["auth.revokeProviderKey:key-9"]);
});

