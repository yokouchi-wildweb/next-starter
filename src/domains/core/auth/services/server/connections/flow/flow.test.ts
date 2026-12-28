// src/domains/core/auth/services/server/connections/flow/flow.test.ts
//
// 提供元の流れの開始と戻り(startConnection・completeConnection)の検査(DB・提供元なし。ログインと用途を足す口・組の一覧は偽物、項目は偽の読み手)。
// - 開始: 流れの cookie と認可の URL(state・nonce・PKCE の S256・頼む用途の要求の和)。セッションが無い = 開いた用途の全部(login が閉なら 404)、
//   ログイン中 = 本人の身元にまだ無い用途だけ(足りなければ提供元へ行かず戻り先へ)。知らない提供元・開いた用途の無い提供元は 404
// - 戻り: ログインはログインの口へ、足すは足す口へ(頼んだ用途・始めた利用者。閉じた用途は落とす)。state 違い・提供元の誤り・verify の拒否・発行元の食い違い・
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
  /** 本人の身元が持つ用途(start の足りない用途の元) */
  held: [] as string[],
  verifyResult: null as unknown,
  verifyError: null as unknown,
  lastVerify: null as Record<string, unknown> | null,
  loginError: null as unknown,
  addError: null as unknown,
};

const pairOf = (provider: string, use: string) => ({ provider, use, info: [], useItem: {}, request: { scopes: [`${use}-scope`] } });
mock.module("../catalogOf", {
  namedExports: {
    connectionCatalogOf: () => ({
      find: (provider: string, use: string) => (state.pairs.has(`${provider}:${use}`) ? pairOf(provider, use) : null),
      usesOf: (provider: string) => [...state.pairs].filter((key) => key.startsWith(`${provider}:`)).map((key) => pairOf(provider, key.split(":")[1])),
      requestOf: (_provider: string, uses: string[]) => ({ scopes: uses.map((use) => `${use}-scope`) }),
    }),
  },
});
mock.module("../store", {
  namedExports: {
    LOGIN_USE: "login",
    findIdentityOfUser: async () => (state.held.length > 0 ? { id: "idn-1" } : null),
    listGrantsOfIdentity: async () => state.held.map((use) => ({ use })),
  },
});
mock.module("../login", {
  namedExports: {
    completeConnectionLogin: async (input: { redirectAfter: string; intent: string; pairs: Array<{ use: string }> }) => {
      calls.push(`login:${input.pairs.map((pair) => pair.use).join(",")}:${input.redirectAfter}${input.intent === "login" ? "" : `:${input.intent}`}`);
      if (state.loginError) throw state.loginError;
      return input.redirectAfter;
    },
  },
});
mock.module("../addUse", {
  namedExports: {
    addConnectionUses: async (input: { userId: string; pairs: Array<{ use: string }> }) => {
      calls.push(`add:${input.userId}:${input.pairs.map((pair) => pair.use).join(",")}`);
      if (state.addError) throw state.addError;
      return { created: [] };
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
  state.held = [];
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
    authorizationUrl: (s, n, r, c, request) =>
      `https://idp.example/auth?state=${s}&nonce=${n}&redirect_uri=${encodeURIComponent(r)}&code_challenge=${c}&scope=${request.scopes.join("+")}`,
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
async function started(options: { intent?: string | null; sessionUserId?: string | null; redirectAfter?: string | null } = {}) {
  const res = responseCookies();
  const { location: authorizationUrl } = await start.startConnection({
    registry,
    providerName: "idp",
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
  assert.equal(flow.url.searchParams.get("scope"), "login-scope notify-scope", "開いた用途の全部の要求の和");
  const stored = JSON.parse(Buffer.from(flow.cookie.value, "base64url").toString("utf-8"));
  assert.equal(stored.mode, "login");
  assert.equal(stored.intent, "login", "intent の省略 = login");
  assert.equal(stored.startUserId, null);
  assert.equal(flow.url.searchParams.get("code_challenge"), createHash("sha256").update(stored.codeVerifier).digest("base64url"));
});

test("開始: 知らない提供元・開いた用途の無い提供元は 404、セッションが無く login が閉なら 404。ログイン中は足りない用途だけ、無ければ戻り先へ", async () => {
  const res = responseCookies();
  const base = { registry, redirectAfter: "/mypage/connections", cookies: res.cookies };
  await assert.rejects(start.startConnection({ ...base, providerName: "zzz", sessionUserId: null }), (e: unknown) => e instanceof DomainError && e.status === 404);
  state.held = ["login"];
  const flow = await started({ sessionUserId: "u1" });
  const stored = JSON.parse(Buffer.from(flow.cookie.value, "base64url").toString("utf-8"));
  assert.deepEqual([stored.mode, stored.startUserId, stored.uses], ["add", "u1", ["notify"]]);
  assert.equal(flow.url.searchParams.get("scope"), "notify-scope", "足りない用途の要求だけ");
  state.held = ["login", "notify"];
  const done = await start.startConnection({ ...base, providerName: "idp", sessionUserId: "u1" });
  assert.equal(done.location, "https://app.example/mypage/connections", "足りない用途が無ければ提供元へ行かない");
  state.pairs = new Set(["idp:notify"]);
  await assert.rejects(start.startConnection({ ...base, providerName: "idp", sessionUserId: null }), (e: unknown) => e instanceof DomainError && e.status === 404);
  state.pairs = new Set();
  await assert.rejects(start.startConnection({ ...base, providerName: "idp", sessionUserId: "u1" }), (e: unknown) => e instanceof DomainError && e.status === 404);
});

test("戻り(ログイン): verify に頼んだ用途・nonce・PKCE の verifier・同じ戻り先を渡し、ログインの口へ。閉じた用途は落とす", async () => {
  const flow = await started();
  const result = await callback(flow, { state: flow.state, code: "c1" });
  assert.deepEqual(result, { redirectTo: "/mypage", error: null });
  assert.deepEqual(calls, ["login:login,notify:/mypage"]);
  assert.deepEqual(state.lastVerify?.uses, ["login", "notify"]);
  calls.length = 0;
  state.pairs.delete("idp:notify");
  await callback(flow, { state: flow.state, code: "c1" });
  assert.deepEqual(calls, ["login:login:/mypage"]);
  state.pairs.add("idp:notify");
  assert.equal(state.lastVerify?.nonce, flow.url.searchParams.get("nonce"));
  assert.equal(state.lastVerify?.redirectUri, "https://app.example/api/auth/connections/idp/callback");
});

test("戻り(足す): 始めた利用者のセッションのままなら足す口へ、違えば invalid_state で戻り先に connection_error", async () => {
  state.held = ["login"];
  const flow = await started({ sessionUserId: "u1", redirectAfter: "/mypage/connections?tab=a" });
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
  // ログインに無いコード(not_available)は failed にする(頼んだ用途が全部閉じた)
  state.pairs = new Set();
  assert.equal((await callback(flow, { state: flow.state, code: "c1" })).redirectTo, "/login?login_error=failed&returnTo=%2Fmypage");
  assert.deepEqual(calls, []);
});

test("戻りの断り(足す): 足す口の誤りのコードを戻り先に(held_by_other)。知らない提供元は 404", async () => {
  state.held = ["login"];
  const flow = await started({ sessionUserId: "u1" });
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
  assert.deepEqual(calls, ["login:login,notify:/mypage:signup"]);
  const odd = await started({ intent: "zzz" });
  assert.equal(JSON.parse(Buffer.from(odd.cookie.value, "base64url").toString("utf-8")).intent, "login");
  const add = await started({ intent: "signup", sessionUserId: "u1" });
  assert.equal(JSON.parse(Buffer.from(add.cookie.value, "base64url").toString("utf-8")).intent, "login");
});
