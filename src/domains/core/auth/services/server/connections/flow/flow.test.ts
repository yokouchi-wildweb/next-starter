// src/domains/core/auth/services/server/connections/flow/flow.test.ts
//
// 提供元の流れの開始と戻り(startConnection・completeConnection)の検査(DB・提供元なし。ログインと用途を足す口・組の一覧は偽物、項目は偽の読み手)。
// - 開始: 流れの cookie と認可の URL(state・nonce・PKCE の S256・用途)、知らない提供元・使えない組は 404、セッションの無い login 以外は 401、
//   セッションがあれば足す流れ(始めた利用者を cookie に)
// - 戻り: ログインはログインの口へ、足すは足す口へ(用途・始めた利用者)。state 違い・提供元の誤り・verify の拒否・発行元の食い違い・
//   組が消えた・始めた利用者と違うセッションは断り、ログインは /login?login_error=、足すは戻り先?connection_error= へ
// 実行: pnpm test src/domains/core/auth/services/server/connections/flow/flow.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

import type { ConnectionProvider, ConnectionProviderRegistry } from "@/lib/authBackend/server";
import { DomainError } from "@/lib/errors";

const calls: string[] = [];
const state = {
  pairs: new Set<string>(["idp:login", "idp:notify"]),
  verifyResult: null as unknown,
  verifyError: null as unknown,
  lastVerify: null as Record<string, unknown> | null,
  loginError: null as unknown,
  addError: null as unknown,
};

mock.module("../catalogOf", {
  namedExports: {
    connectionCatalogOf: () => ({
      find: (provider: string, use: string) => (state.pairs.has(`${provider}:${use}`) ? { provider, use, info: [], useItem: {} } : null),
    }),
  },
});
mock.module("../login", {
  namedExports: {
    completeConnectionLogin: async (input: { redirectAfter: string; intent: string; pair: { use: string } }) => {
      calls.push(`login:${input.pair.use}:${input.redirectAfter}${input.intent === "login" ? "" : `:${input.intent}`}`);
      if (state.loginError) throw state.loginError;
      return input.redirectAfter;
    },
  },
});
mock.module("../addUse", {
  namedExports: {
    addConnectionUse: async (input: { userId: string; pair: { use: string } }) => {
      calls.push(`add:${input.userId}:${input.pair.use}`);
      if (state.addError) throw state.addError;
      return { created: true };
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

let start: typeof import("./start");
let complete: typeof import("./complete");
let rejectedError: typeof import("@/lib/authBackend/server").AuthCredentialRejectedError;
before(async () => {
  start = await import("./start");
  complete = await import("./complete");
  rejectedError = (await import("@/lib/authBackend/server")).AuthCredentialRejectedError;
});

beforeEach(() => {
  calls.length = 0;
  state.pairs = new Set(["idp:login", "idp:notify"]);
  state.verifyResult = { issuer: "https://idp.example", subject: "S1", email: null, emailVerified: false, displayName: null, authTime: 1, received: {}, grantedScopes: null, keys: [] };
  state.verifyError = null;
  state.lastVerify = null;
  state.loginError = null;
  state.addError = null;
  mock.method(console, "error", () => {});
});

const provider: ConnectionProvider = {
  name: "idp",
  issuer: "https://idp.example",
  label: "IdP",
  proof: { kind: "oidc" },
  uses: ["login", "notify"],
  buildRequest: () => ({ scopes: ["openid"] }),
  keySlots: [],
  inAppBrowserUsable: true,
  start: {
    authorizationUrl: (s, n, r, c, use) =>
      `https://idp.example/auth?state=${s}&nonce=${n}&redirect_uri=${encodeURIComponent(r)}&code_challenge=${c}&use=${use}`,
  },
  verify: async (input) => {
    state.lastVerify = input;
    if (state.verifyError) throw state.verifyError;
    return state.verifyResult as Awaited<ReturnType<ConnectionProvider["verify"]>>;
  },
};
const registry: ConnectionProviderRegistry = {
  list: () => [provider],
  find: (name) => (name === provider.name ? provider : null),
  findByIssuer: (issuer) => (issuer === provider.issuer ? provider : null),
  isKnown: (name) => name === provider.name,
  findWebhook: () => null,
  listWebhooks: () => [],
};

/** 開始して、戻りに使う cookie の読み手と state を返す */
async function started(options: { use?: string | null; intent?: string | null; sessionUserId?: string | null; redirectAfter?: string | null } = {}) {
  const res = responseCookies();
  const { authorizationUrl } = await start.startConnection({
    registry,
    providerName: "idp",
    use: options.use ?? null,
    intent: options.intent ?? null,
    redirectAfter: options.redirectAfter ?? "/mypage",
    sessionUserId: options.sessionUserId ?? null,
    cookies: res.cookies,
  });
  const url = new URL(authorizationUrl);
  const cookie = res.jar.get("auth_connection_idp");
  assert.ok(cookie);
  return {
    url,
    cookie,
    reader: { get: (name: string) => (name === "auth_connection_idp" ? { value: cookie.value } : undefined) },
    state: url.searchParams.get("state") ?? "",
  };
}

async function callback(flow: Awaited<ReturnType<typeof started>>, query: Record<string, string>, sessionUserId: string | null = null) {
  const res = responseCookies();
  const result = await complete.completeConnection({
    registry,
    providerName: "idp",
    query: new URLSearchParams(query),
    requestCookies: flow.reader,
    responseCookies: res.cookies,
    sessionUserId,
    ip: "203.0.113.1",
  });
  assert.equal(res.jar.get("auth_connection_idp")?.options.maxAge, 0, "流れの cookie は成功・失敗とも消す");
  return result;
}

test("開始: cookie(httpOnly・lax・path・600 秒)と認可の URL(戻り先・PKCE の S256・用途)", async () => {
  const flow = await started();
  assert.equal(flow.cookie.options.httpOnly, true);
  assert.equal(flow.cookie.options.sameSite, "lax");
  assert.equal(flow.cookie.options.path, "/api/auth/connections/idp");
  assert.equal(flow.cookie.options.maxAge, 600);
  assert.equal(flow.url.searchParams.get("redirect_uri"), "https://app.example/api/auth/connections/idp/callback");
  assert.equal(flow.url.searchParams.get("use"), "login");
  const stored = JSON.parse(Buffer.from(flow.cookie.value, "base64url").toString("utf-8"));
  assert.equal(stored.mode, "login");
  assert.equal(stored.intent, "login", "intent の省略 = login");
  assert.equal(stored.startUserId, null);
  assert.equal(flow.url.searchParams.get("code_challenge"), createHash("sha256").update(stored.codeVerifier).digest("base64url"));
});

test("開始: 知らない提供元・使えない組は 404、セッションの無い login 以外は 401、セッションがあれば足す流れ", async () => {
  const res = responseCookies();
  const base = { registry, redirectAfter: null, cookies: res.cookies };
  await assert.rejects(start.startConnection({ ...base, providerName: "zzz", use: null, sessionUserId: null }), (e: unknown) => e instanceof DomainError && e.status === 404);
  await assert.rejects(start.startConnection({ ...base, providerName: "idp", use: "api", sessionUserId: "u1" }), (e: unknown) => e instanceof DomainError && e.status === 404);
  await assert.rejects(start.startConnection({ ...base, providerName: "idp", use: "notify", sessionUserId: null }), (e: unknown) => e instanceof DomainError && e.status === 401);
  const flow = await started({ use: "notify", sessionUserId: "u1" });
  const stored = JSON.parse(Buffer.from(flow.cookie.value, "base64url").toString("utf-8"));
  assert.deepEqual([stored.mode, stored.startUserId, stored.use], ["add", "u1", "notify"]);
});

test("戻り(ログイン): verify に用途・nonce・PKCE の verifier・同じ戻り先を渡し、ログインの口へ", async () => {
  const flow = await started();
  const result = await callback(flow, { state: flow.state, code: "c1" });
  assert.deepEqual(result, { redirectTo: "/mypage", error: null });
  assert.deepEqual(calls, ["login:login:/mypage"]);
  assert.equal(state.lastVerify?.use, "login");
  assert.equal(state.lastVerify?.nonce, flow.url.searchParams.get("nonce"));
  assert.equal(state.lastVerify?.redirectUri, "https://app.example/api/auth/connections/idp/callback");
});

test("戻り(足す): 始めた利用者のセッションのままなら足す口へ、違えば invalid_state で戻り先に connection_error", async () => {
  const flow = await started({ use: "notify", sessionUserId: "u1", redirectAfter: "/mypage/connections?tab=a" });
  assert.deepEqual(await callback(flow, { state: flow.state, code: "c1" }, "u1"), { redirectTo: "/mypage/connections?tab=a", error: null });
  assert.deepEqual(calls, ["add:u1:notify"]);
  calls.length = 0;
  const other = await callback(flow, { state: flow.state, code: "c1" }, "u2");
  assert.deepEqual(other, { redirectTo: "/mypage/connections?tab=a&connection_error=invalid_state", error: "invalid_state" });
  assert.deepEqual(calls, []);
});

test("戻りの断り: state 違い・提供元の誤り・verify の拒否・発行元の食い違い・組が消えた(流れが読めれば始めた画面の行き先 returnTo を保つ)", async () => {
  const flow = await started();
  assert.equal((await callback(flow, { state: "other", code: "c1" })).redirectTo, "/login?login_error=invalid_state");
  assert.equal((await callback(flow, { state: flow.state, error: "access_denied" })).redirectTo, "/login?login_error=provider_error&returnTo=%2Fmypage");
  state.verifyError = new rejectedError();
  assert.equal((await callback(flow, { state: flow.state, code: "c1" })).redirectTo, "/login?login_error=rejected&returnTo=%2Fmypage");
  state.verifyError = null;
  state.verifyResult = { ...(state.verifyResult as object), issuer: "https://other.example" };
  assert.equal((await callback(flow, { state: flow.state, code: "c1" })).redirectTo, "/login?login_error=rejected&returnTo=%2Fmypage");
  // ログインに無いコード(not_available)は failed にする
  state.pairs.delete("idp:login");
  assert.equal((await callback(flow, { state: flow.state, code: "c1" })).redirectTo, "/login?login_error=failed&returnTo=%2Fmypage");
  assert.deepEqual(calls, []);
});

test("戻りの断り(足す): 足す口の誤りのコードを戻り先に(held_by_other)。知らない提供元は 404", async () => {
  const flow = await started({ use: "notify", sessionUserId: "u1" });
  const { ConnectionFlowError } = await import("./errors");
  state.addError = new ConnectionFlowError("held_by_other", "x");
  assert.equal((await callback(flow, { state: flow.state, code: "c1" }, "u1")).redirectTo, "/mypage?connection_error=held_by_other");
  await assert.rejects(
    complete.completeConnection({
      registry,
      providerName: "zzz",
      query: new URLSearchParams(),
      requestCookies: flow.reader,
      responseCookies: responseCookies().cookies,
      sessionUserId: null,
    }),
    (e: unknown) => e instanceof DomainError && e.status === 404,
  );
});

test("入口 intent: signup は流れの cookie が運んでログインの口へ渡す、知らない値・ログイン中の add は login(D124)", async () => {
  const signupFlow = await started({ intent: "signup" });
  assert.deepEqual(await callback(signupFlow, { state: signupFlow.state, code: "c1" }), { redirectTo: "/mypage", error: null });
  assert.deepEqual(calls, ["login:login:/mypage:signup"]);
  const odd = await started({ intent: "zzz" });
  assert.equal(JSON.parse(Buffer.from(odd.cookie.value, "base64url").toString("utf-8")).intent, "login");
  const add = await started({ use: "notify", intent: "signup", sessionUserId: "u1" });
  assert.equal(JSON.parse(Buffer.from(add.cookie.value, "base64url").toString("utf-8")).intent, "login");
});
