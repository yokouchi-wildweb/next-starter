// src/lib/google/connectionProvider/createGoogleConnectionProvider.test.ts
// Google の提供元の項目の検査(外部通信なし): 宣言・認可の URL(nonce・PKCE)・交換の断りと障害・設定が無ければ出ない。
// ID トークンの検証そのものは @/lib/oidcVerify の検査が持つ(同じ形の LINE の項目の検査も)
// 実行: pnpm test src/lib/google/connectionProvider/createGoogleConnectionProvider.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { afterEach, before, test } from "node:test";
import assert from "node:assert/strict";

let createGoogleConnectionProvider: typeof import("./createGoogleConnectionProvider").createGoogleConnectionProvider;
let AuthCredentialRejectedError: typeof import("@/lib/authBackend/server").AuthCredentialRejectedError;
before(async () => {
  ({ createGoogleConnectionProvider } = await import("./createGoogleConnectionProvider"));
  ({ AuthCredentialRejectedError } = await import("@/lib/authBackend/server"));
});

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const providerOf = (configured = true) =>
  createGoogleConnectionProvider({ client: { clientId: () => (configured ? "cid" : undefined), clientSecret: () => "secret" } });
const input = { code: "code-1", nonce: "n", redirectUri: "https://app.example/cb", codeVerifier: "verifier-1" };

test("宣言: 証し oidc・用途 login だけ・鍵なし・アプリ内ブラウザでは使えない・発行元 https://accounts.google.com", () => {
  const provider = providerOf();
  assert.equal(provider.issuer, "https://accounts.google.com");
  assert.deepEqual(provider.proof, { kind: "oidc" });
  assert.deepEqual(provider.uses, ["login"]);
  assert.deepEqual(provider.keySlots, []);
  assert.equal(provider.inAppBrowserUsable, false);
  assert.throws(() => provider.buildRequest("api"), /用途 api/);
});

test("認可の URL: client_id・state・nonce・openid email profile・PKCE の S256", async () => {
  const url = new URL(await providerOf().start.authorizationUrl("st", "nonce-1", input.redirectUri, "ch"));
  assert.equal(`${url.origin}${url.pathname}`, "https://accounts.google.com/o/oauth2/v2/auth");
  assert.equal(url.searchParams.get("client_id"), "cid");
  assert.equal(url.searchParams.get("nonce"), "nonce-1");
  assert.equal(url.searchParams.get("scope"), "openid email profile");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
});

test("断る: 交換の 400・id_token の無い応答は AuthCredentialRejectedError、500 はそのまま", async () => {
  globalThis.fetch = (async () => new Response("bad", { status: 400 })) as typeof fetch;
  await assert.rejects(providerOf().verify(input), (error: unknown) => error instanceof AuthCredentialRejectedError);
  globalThis.fetch = (async () => new Response(JSON.stringify({ access_token: "a" }), { status: 200 })) as typeof fetch;
  await assert.rejects(providerOf().verify(input), (error: unknown) => error instanceof AuthCredentialRejectedError);
  globalThis.fetch = (async () => new Response("down", { status: 500 })) as typeof fetch;
  await assert.rejects(providerOf().verify(input), (error: unknown) => !(error instanceof AuthCredentialRejectedError) && /500/.test(String(error)));
});

test("設定: クライアントの ID か秘密が無ければ isConfigured が false", () => {
  assert.equal(providerOf(false).isConfigured?.(), false);
  assert.equal(providerOf(true).isConfigured?.(), true);
});
