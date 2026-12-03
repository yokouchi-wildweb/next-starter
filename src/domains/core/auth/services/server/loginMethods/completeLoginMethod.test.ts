// src/domains/core/auth/services/server/loginMethods/completeLoginMethod.test.ts
//
// 外部ログインの流れ(startLoginMethod・completeLoginMethod)の検査(DB・提供元なし。身元の口とセッションの口は偽物、項目は偽の読み手)。
// - 開始: 流れの cookie と認可の URL(state・nonce・PKCE の S256)、知らない名前は 404
// - 戻り: 新規は作って結んでセッション / 既存は作らない / withdrawn は作る(再登録)/ 休会中は /reactivate
// - 断る: state 違い(invalid_state)・提供元の誤り・verify の拒否(rejected)・発行元の食い違い(rejected)・403(forbidden)
// - 値: 別の利用者が持つ外部の id(guide・ask = linked_account / separate = 作る)・退会済み(refuse = withdrawn / rejoin = 作る)・
//   表示名(設定 → 項目の既定 → null = 作り手の「ユーザー」)
// - 認証時刻: 項目が返さなければコードを交換した時刻、手段は oauth
// 実行: pnpm test src/domains/core/auth/services/server/loginMethods/completeLoginMethod.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

import type { ConnectionProvider, ConnectionProviderRegistry } from "@/lib/authBackend/server";
import { DomainError } from "@/lib/errors";

const calls: string[] = [];
const state = {
  existing: null as Record<string, unknown> | null,
  bound: true,
  sessionError: null as unknown,
  requiresReactivation: false,
  lastBind: null as Record<string, unknown> | null,
  verifyResult: null as unknown,
  verifyError: null as unknown,
  lastVerify: null as Record<string, unknown> | null,
  owner: null as string | null,
};
const config = {
  sameEmailPolicy: "guide" as "separate" | "guide" | "ask",
  loginMethodWithdrawn: "rejoin" as "rejoin" | "refuse",
  loginMethodDisplayNames: {} as Record<string, string>,
};
mock.module("@/domains/core/auth/config", { namedExports: { authConfig: config } });
mock.module("./externalIdOwner", {
  namedExports: {
    findExternalIdOwner: async (key: { issuer: string; subject: string }) => {
      calls.push(`owner:${key.subject}`);
      return state.owner;
    },
  },
});

mock.module("../identity", {
  namedExports: {
    findByIdentity: async (key: { issuer: string; subject: string }) => {
      calls.push(`find:${key.subject}`);
      return state.existing;
    },
    createWithIdentity: async (input: { identity: { subject: string }; displayName: unknown; ip?: string }) => {
      calls.push(`create:${input.identity.subject}:${input.displayName}:${input.ip}`);
      return { user: { id: "u1" }, isNewUser: true, isRejoin: false };
    },
    bindVerifiedIdentity: async (verified: Record<string, unknown>) => {
      calls.push("bind");
      state.lastBind = verified;
      return state.bound ? { user: { id: "u1" } } : null;
    },
  },
});
mock.module("../session/establishSession", {
  namedExports: {
    establishSession: async (params: { ip?: string }) => {
      calls.push(`session:${params.ip}`);
      if (state.sessionError) throw state.sessionError;
      return { requiresReactivation: state.requiresReactivation };
    },
  },
});
mock.module("@/lib/url", {
  namedExports: {
    getAppBaseUrl: () => "https://app.example",
    sanitizeRedirectPath: (value: unknown, fallback = "/") =>
      typeof value === "string" && value.startsWith("/") && !value.startsWith("//") ? value : fallback,
  },
});

/** 偽の応答の cookie(set だけ) */
function responseCookies() {
  const jar = new Map<string, { value: string; options: Record<string, unknown> }>();
  return {
    jar,
    cookies: {
      set: (name: string, value: string, options: Record<string, unknown>) => {
        jar.set(name, { value, options });
      },
    } as unknown as import("next/dist/compiled/@edge-runtime/cookies").ResponseCookies,
  };
}

let flow: typeof import("./index");
let issuer: Pick<typeof import("@/lib/authBackend/server"), "LOCAL_AUTH_ISSUER" | "AuthCredentialRejectedError">;
before(async () => {
  flow = await import("./index");
  const server = await import("@/lib/authBackend/server");
  issuer = { LOCAL_AUTH_ISSUER: server.LOCAL_AUTH_ISSUER, AuthCredentialRejectedError: server.AuthCredentialRejectedError };
});

beforeEach(() => {
  calls.length = 0;
  state.existing = null;
  state.bound = true;
  state.sessionError = null;
  state.requiresReactivation = false;
  state.lastBind = null;
  state.verifyResult = { issuer: "https://idp.example", subject: "S1", email: "a@example.com", emailVerified: true, authTime: 1700000000 };
  state.verifyError = null;
  state.lastVerify = null;
  state.owner = null;
  config.sameEmailPolicy = "guide";
  config.loginMethodWithdrawn = "rejoin";
  config.loginMethodDisplayNames = {};
  mock.method(console, "error", () => {});
});

const methodOf = (overrides: Partial<ConnectionProvider> = {}): ConnectionProvider => ({
  name: "idp",
  issuer: "https://idp.example",
  label: "IdP",
  proof: { kind: "oidc" },
  uses: ["login"],
  buildRequest: () => ({ scopes: ["openid"] }),
  keySlots: [],
  inAppBrowserUsable: true,
  start: {
    authorizationUrl: (s, n, r, c) => `https://idp.example/auth?state=${s}&nonce=${n}&redirect_uri=${encodeURIComponent(r)}&code_challenge=${c}`,
  },
  verify: async (input) => {
    state.lastVerify = input;
    if (state.verifyError) throw state.verifyError;
    return state.verifyResult as Awaited<ReturnType<ConnectionProvider["verify"]>>;
  },
  ...overrides,
});

const registryOf = (method: ConnectionProvider): ConnectionProviderRegistry => ({
  list: () => [method],
  find: (name) => (name === method.name ? method : null),
  findByIssuer: (issuer) => (issuer === method.issuer ? method : null),
  isKnown: (name) => name === method.name,
});

/** 開始して、戻りに使う cookie と state を返す */
async function started(method: ConnectionProvider, redirectAfter: string | null = "/mypage") {
  const { jar, cookies } = responseCookies();
  const { authorizationUrl } = await flow.startLoginMethod({ registry: registryOf(method), name: method.name, redirectAfter, cookies });
  const url = new URL(authorizationUrl);
  const cookie = jar.get("auth_login_method_idp");
  assert.ok(cookie);
  return { url, cookie, stateValue: url.searchParams.get("state") ?? "" };
}

async function completed(method: ConnectionProvider, query: Record<string, string>, cookieValue: string | undefined) {
  const { jar, cookies } = responseCookies();
  const result = await flow.completeLoginMethod({
    registry: registryOf(method),
    name: method.name,
    query: new URLSearchParams(query),
    requestCookies: { get: (name) => (name === "auth_login_method_idp" && cookieValue ? { value: cookieValue } : undefined) },
    responseCookies: cookies,
    ip: "198.51.100.7",
  });
  return { result, jar };
}

test("開始: 流れの cookie(httpOnly・lax・path 絞り)と認可の URL(戻り先は getAppBaseUrl、PKCE は S256)", async () => {
  const method = methodOf();
  const { url, cookie } = await started(method);
  const saved = JSON.parse(Buffer.from(cookie.value, "base64url").toString("utf-8"));
  assert.equal(url.searchParams.get("state"), saved.state);
  assert.equal(url.searchParams.get("nonce"), saved.nonce);
  assert.equal(url.searchParams.get("redirect_uri"), "https://app.example/api/auth/methods/idp/callback");
  assert.equal(url.searchParams.get("code_challenge"), createHash("sha256").update(saved.codeVerifier).digest("base64url"));
  assert.equal(saved.redirectAfter, "/mypage");
  assert.equal(cookie.options.httpOnly, true);
  assert.equal(cookie.options.sameSite, "lax");
  assert.equal(cookie.options.path, "/api/auth/methods/idp");
  await assert.rejects(
    flow.startLoginMethod({ registry: registryOf(method), name: "nope", redirectAfter: null, cookies: responseCookies().cookies }),
    (error: unknown) => error instanceof DomainError && error.status === 404,
  );
});

test("戻り: 新規は作って結び(手段 oauth・項目の認証時刻)、セッションを出して redirect_after へ。流れの cookie を消す", async () => {
  const method = methodOf();
  const { cookie, stateValue } = await started(method);
  const { result, jar } = await completed(method, { code: "c1", state: stateValue }, cookie.value);
  assert.deepEqual(result, { redirectTo: "/mypage", error: null });
  assert.deepEqual(calls, ["find:S1", "owner:S1", "create:S1:null:198.51.100.7", "bind", "session:198.51.100.7"]);
  const saved = JSON.parse(Buffer.from(cookie.value, "base64url").toString("utf-8"));
  assert.deepEqual(state.lastVerify, {
    code: "c1",
    nonce: saved.nonce,
    redirectUri: "https://app.example/api/auth/methods/idp/callback",
    codeVerifier: saved.codeVerifier,
  });
  assert.deepEqual(state.lastBind, {
    accountId: "S1",
    email: "a@example.com",
    phoneNumber: null,
    authTime: 1700000000,
    issuer: "https://idp.example",
    method: "oauth",
  });
  assert.equal(jar.get("auth_login_method_idp")?.options.maxAge, 0);
});

test("戻り: 既存の active は作らない、withdrawn・pending は作る(上流の再登録・本登録)、休会中は /reactivate", async () => {
  const method = methodOf();
  for (const [status, creates] of [["active", false], ["withdrawn", true], ["pending", true]] as const) {
    calls.length = 0;
    state.existing = { id: "u1", status };
    const { cookie, stateValue } = await started(method);
    await completed(method, { code: "c1", state: stateValue }, cookie.value);
    assert.equal(calls.some((c) => c.startsWith("create:")), creates, status);
  }
  state.existing = { id: "u1", status: "inactive" };
  state.requiresReactivation = true;
  const { cookie, stateValue } = await started(method);
  const { result } = await completed(method, { code: "c1", state: stateValue }, cookie.value);
  assert.equal(result.redirectTo, "/reactivate");
});

test("認証時刻: 項目が返さなければコードを交換した時刻", async () => {
  state.verifyResult = { issuer: "https://idp.example", subject: "S1", email: null, emailVerified: false, authTime: null };
  const method = methodOf();
  const { cookie, stateValue } = await started(method);
  const before = Math.floor(Date.now() / 1000);
  await completed(method, { code: "c1", state: stateValue }, cookie.value);
  const authTime = state.lastBind?.authTime as number;
  assert.ok(authTime >= before && authTime <= Math.floor(Date.now() / 1000));
});

test("断る: state 違い・cookie 無しは invalid_state、提供元の誤り・コード無しは provider_error(何も呼ばない)", async () => {
  const method = methodOf();
  const { cookie, stateValue } = await started(method);
  for (const [query, value, code] of [
    [{ code: "c1", state: "other" }, cookie.value, "invalid_state"],
    [{ code: "c1", state: stateValue }, undefined, "invalid_state"],
    [{ error: "access_denied", state: stateValue }, cookie.value, "provider_error"],
    [{ state: stateValue }, cookie.value, "provider_error"],
  ] as const) {
    const { result } = await completed(method, query, value);
    assert.deepEqual(result, { redirectTo: `/login?login_error=${code}`, error: code });
  }
  assert.deepEqual(calls, []);
  assert.equal(state.lastVerify, null);
});

test("断る: verify の拒否・発行元の食い違いは rejected、403 は forbidden、自前の発行元を名乗る項目は failed", async () => {
  const method = methodOf();
  state.verifyError = new issuer.AuthCredentialRejectedError();
  let started_ = await started(method);
  assert.equal((await completed(method, { code: "c1", state: started_.stateValue }, started_.cookie.value)).result.error, "rejected");

  state.verifyError = null;
  state.verifyResult = { issuer: "https://other.example", subject: "S1", email: null, emailVerified: false, authTime: 1 };
  started_ = await started(method);
  assert.equal((await completed(method, { code: "c1", state: started_.stateValue }, started_.cookie.value)).result.error, "rejected");
  assert.deepEqual(calls, []);

  state.verifyResult = { issuer: "https://idp.example", subject: "S1", email: null, emailVerified: false, authTime: 1 };
  state.existing = { id: "u1", status: "security_locked" };
  state.sessionError = new DomainError("アカウントがロックされています。", { status: 403 });
  started_ = await started(method);
  assert.equal((await completed(method, { code: "c1", state: started_.stateValue }, started_.cookie.value)).result.error, "forbidden");

  const local = methodOf({ issuer: issuer.LOCAL_AUTH_ISSUER });
  started_ = await started(local);
  assert.equal((await completed(local, { code: "c1", state: started_.stateValue }, started_.cookie.value)).result.error, "failed");
});

test("値 sameEmailPolicy: 別の利用者が持つ外部の id は guide・ask で作らず linked_account、separate は作る。持ち主が居なければ聞くだけ", async () => {
  const method = methodOf();
  state.owner = "u-other";
  for (const policy of ["guide", "ask"] as const) {
    calls.length = 0;
    config.sameEmailPolicy = policy;
    const { cookie, stateValue } = await started(method);
    const { result } = await completed(method, { code: "c1", state: stateValue }, cookie.value);
    assert.deepEqual(result, { redirectTo: "/login?login_error=linked_account", error: "linked_account" }, policy);
    assert.equal(calls.some((c) => c.startsWith("create:") || c === "bind"), false, policy);
  }
  calls.length = 0;
  config.sameEmailPolicy = "separate";
  const { cookie, stateValue } = await started(method);
  const { result } = await completed(method, { code: "c1", state: stateValue }, cookie.value);
  assert.equal(result.error, null);
  assert.deepEqual(calls, ["find:S1", "create:S1:null:198.51.100.7", "bind", "session:198.51.100.7"]);
});

test("値 sameEmailPolicy: 身元で引ける利用者が居れば持ち主を聞かない(今までどおりログイン)", async () => {
  const method = methodOf();
  state.existing = { id: "u1", status: "active" };
  state.owner = "u-other";
  const { cookie, stateValue } = await started(method);
  const { result } = await completed(method, { code: "c1", state: stateValue }, cookie.value);
  assert.equal(result.error, null);
  assert.equal(calls.some((c) => c.startsWith("owner:")), false);
});

test("値 loginMethodWithdrawn: refuse は退会済みを withdrawn で断り作らない、rejoin は作る", async () => {
  const method = methodOf();
  state.existing = { id: "u1", status: "withdrawn" };
  config.loginMethodWithdrawn = "refuse";
  let started1 = await started(method);
  const refused = await completed(method, { code: "c1", state: started1.stateValue }, started1.cookie.value);
  assert.deepEqual(refused.result, { redirectTo: "/login?login_error=withdrawn", error: "withdrawn" });
  assert.equal(calls.some((c) => c.startsWith("create:")), false);
  calls.length = 0;
  config.loginMethodWithdrawn = "rejoin";
  started1 = await started(method);
  const rejoined = await completed(method, { code: "c1", state: started1.stateValue }, started1.cookie.value);
  assert.equal(rejoined.result.error, null);
  assert.equal(calls.some((c) => c.startsWith("create:")), true);
});

test("表示名: 設定 loginMethodDisplayNames → 項目の defaultDisplayName → null(作り手の「ユーザー」)", async () => {
  const withDefault = methodOf({ defaultDisplayName: "IdPユーザー" });
  let s1 = await started(withDefault);
  await completed(withDefault, { code: "c1", state: s1.stateValue }, s1.cookie.value);
  assert.ok(calls.includes("create:S1:IdPユーザー:198.51.100.7"));
  calls.length = 0;
  config.loginMethodDisplayNames = { idp: "設定の名前" };
  s1 = await started(withDefault);
  await completed(withDefault, { code: "c1", state: s1.stateValue }, s1.cookie.value);
  assert.ok(calls.includes("create:S1:設定の名前:198.51.100.7"));
});
