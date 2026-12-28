// src/lib/x/connectionProvider/createXConnectionProvider.test.ts
// X の提供元の項目の検査(外部通信なし: fetch を偽物にする。応答は X の文書の形): 宣言・認可の URL(PKCE・用途ごとの範囲)・コードの交換と利用者の API で身元・
// login の confirmed_email(在る = 確かめたメール、無い = null)・api の用途だけ鍵・断り(4xx)と障害(5xx)の分け方・取り消し・設定が無ければ出ない
// 実行: pnpm test src/lib/x/connectionProvider/createXConnectionProvider.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { afterEach, before, test } from "node:test";
import assert from "node:assert/strict";

let createXConnectionProvider: typeof import("./createXConnectionProvider").createXConnectionProvider;
let AuthCredentialRejectedError: typeof import("@/lib/authBackend/server").AuthCredentialRejectedError;
before(async () => {
  ({ createXConnectionProvider } = await import("./createXConnectionProvider"));
  ({ AuthCredentialRejectedError } = await import("@/lib/authBackend/server"));
});

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

type Call = { url: string; init?: RequestInit };
function fakeFetch(responses: Record<string, () => Response>): Call[] {
  const calls: Call[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    const key = Object.keys(responses).find((prefix) => url.startsWith(prefix));
    if (!key) throw new Error(`unexpected ${url}`);
    return responses[key]();
  }) as typeof fetch;
  return calls;
}

const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status });
const providerOf = (configured = true) =>
  createXConnectionProvider({ client: { clientId: () => (configured ? "cid" : undefined), clientSecret: () => "secret" } });
const input = { code: "code-1", nonce: "n", redirectUri: "https://app.example/cb", codeVerifier: "verifier-1", uses: ["login"] };

test("宣言: 証し oauth2・用途 login と api・鍵の枠 oauth2・アプリ内ブラウザで使える・発行元 https://x.com", () => {
  const provider = providerOf();
  assert.equal(provider.issuer, "https://x.com");
  assert.deepEqual(provider.proof, { kind: "oauth2" });
  assert.deepEqual(provider.uses, ["login", "api"]);
  assert.deepEqual(provider.keySlots, ["oauth2"]);
  assert.equal(provider.inAppBrowserUsable, true);
  assert.throws(() => provider.buildRequest("notify"), /用途 notify/);
});

test("認可の URL: 呼び手の state と PKCE の S256、範囲は用途ごと", async () => {
  const provider = providerOf();
  const login = new URL(await provider.start.authorizationUrl("st", "n", input.redirectUri, "ch", provider.buildRequest("login")));
  assert.equal(login.searchParams.get("state"), "st");
  assert.equal(login.searchParams.get("code_challenge"), "ch");
  assert.equal(login.searchParams.get("code_challenge_method"), "S256");
  assert.equal(login.searchParams.get("scope"), "users.read tweet.read users.email");
  const api = new URL(await provider.start.authorizationUrl("st", "n", input.redirectUri, "ch", provider.buildRequest("api")));
  assert.equal(api.searchParams.get("scope"), "tweet.read tweet.write users.read offline.access");
});

// X の文書の形: トークンの応答 {token_type, access_token, refresh_token, expires_in, scope}・利用者の API {data: {id, name, username, confirmed_email}}
const tokenBody = (scope: string) => ({ token_type: "bearer", access_token: "at", refresh_token: "rt", expires_in: 7200, scope });
const meBody = (confirmedEmail?: string) => ({
  data: { id: "123", name: "はなこ", username: "hanako", ...(confirmedEmail === undefined ? {} : { confirmed_email: confirmedEmail }) },
});

test("確かめる: コードを交換し、利用者の API の id を subject に。login は confirmed_email を確かめたメールとして返す。鍵は api の用途だけ", async () => {
  let calls = fakeFetch({
    "https://api.x.com/2/oauth2/token": json(tokenBody("users.read tweet.read users.email")),
    "https://api.x.com/2/users/me": json(meBody("hanako@example.com")),
  });
  const login = await providerOf().verify(input);
  assert.equal(login.subject, "123");
  assert.equal(login.issuer, "https://x.com");
  assert.equal(login.authTime, null);
  assert.equal(login.email, "hanako@example.com");
  assert.equal(login.emailVerified, true);
  assert.deepEqual(login.received, { name: "はなこ", preferred_username: "hanako" });
  assert.deepEqual(login.grantedScopes, ["users.read", "tweet.read", "users.email"]);
  assert.deepEqual(login.keys, []);
  const body = new URLSearchParams(String(calls[0].init?.body));
  assert.equal(body.get("code_verifier"), "verifier-1");
  assert.match(String((calls[0].init?.headers as Record<string, string>).Authorization), /^Basic /);
  assert.equal(new URL(calls[1].url).searchParams.get("user.fields"), "name,username,confirmed_email");
  calls = fakeFetch({
    "https://api.x.com/2/oauth2/token": json(tokenBody("tweet.read tweet.write users.read offline.access")),
    "https://api.x.com/2/users/me": json(meBody()),
  });
  const api = await providerOf().verify({ ...input, uses: ["api"] });
  assert.equal(new URL(calls[1].url).searchParams.get("user.fields"), "name,username");
  assert.equal(api.email, null);
  assert.equal(api.keys.length, 1);
  assert.equal(api.keys[0].slot, "oauth2");
  assert.equal(api.keys[0].accessToken, "at");
  assert.equal(api.keys[0].refreshToken, "rt");
  assert.ok(api.keys[0].expiresAt instanceof Date);
});

test("メールが無い: X が confirmed_email を返さなければ email は null・確かめていない", async () => {
  fakeFetch({
    "https://api.x.com/2/oauth2/token": json(tokenBody("users.read tweet.read users.email")),
    "https://api.x.com/2/users/me": json(meBody()),
  });
  const login = await providerOf().verify(input);
  assert.equal(login.email, null);
  assert.equal(login.emailVerified, false);
});

test("断る: 交換の 400・id の無い応答は AuthCredentialRejectedError、500 はそのまま", async () => {
  fakeFetch({ "https://api.x.com/2/oauth2/token": () => new Response("bad", { status: 400 }) });
  await assert.rejects(providerOf().verify(input), (error: unknown) => error instanceof AuthCredentialRejectedError);
  fakeFetch({
    "https://api.x.com/2/oauth2/token": json({ access_token: "at" }),
    "https://api.x.com/2/users/me": json({ data: {} }),
  });
  await assert.rejects(providerOf().verify(input), (error: unknown) => error instanceof AuthCredentialRejectedError);
  fakeFetch({ "https://api.x.com/2/oauth2/token": () => new Response("down", { status: 500 }) });
  await assert.rejects(providerOf().verify(input), (error: unknown) => !(error instanceof AuthCredentialRejectedError) && /500/.test(String(error)));
});

test("取り消し: アクセストークンとリフレッシュトークンを順に取り消す", async () => {
  const calls = fakeFetch({ "https://api.x.com/2/oauth2/revoke": json({ revoked: true }) });
  await providerOf().revoke?.({ slot: "oauth2", accessToken: "at", refreshToken: "rt", expiresAt: null });
  assert.deepEqual(
    calls.map((call) => new URLSearchParams(String(call.init?.body)).get("token_type_hint")),
    ["access_token", "refresh_token"],
  );
});

test("取り直し: リフレッシュトークンで新しい鍵、返らなければ元のリフレッシュトークンを残す・無ければ断る", async () => {
  const calls = fakeFetch({ "https://api.x.com/2/oauth2/token": json({ access_token: "at2", refresh_token: "rt2", expires_in: 7200 }) });
  const refreshed = await providerOf().refresh?.({ slot: "oauth2", accessToken: "at", refreshToken: "rt", expiresAt: null });
  assert.equal(refreshed?.accessToken, "at2");
  assert.equal(refreshed?.refreshToken, "rt2");
  assert.ok(refreshed?.expiresAt instanceof Date);
  const body = new URLSearchParams(String(calls[0].init?.body));
  assert.equal(body.get("grant_type"), "refresh_token");
  assert.equal(body.get("refresh_token"), "rt");
  fakeFetch({ "https://api.x.com/2/oauth2/token": json({ access_token: "at3" }) });
  assert.equal((await providerOf().refresh?.({ slot: "oauth2", accessToken: "at", refreshToken: "rt", expiresAt: null }))?.refreshToken, "rt");
  await assert.rejects(
    async () => providerOf().refresh?.({ slot: "oauth2", accessToken: "at", refreshToken: null, expiresAt: null }),
    (error: unknown) => error instanceof AuthCredentialRejectedError,
  );
});

test("設定: クライアントの ID か秘密が無ければ isConfigured が false", () => {
  assert.equal(providerOf(false).isConfigured?.(), false);
  assert.equal(providerOf(true).isConfigured?.(), true);
});
