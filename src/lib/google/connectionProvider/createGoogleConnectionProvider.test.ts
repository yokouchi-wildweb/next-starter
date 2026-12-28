// src/lib/google/connectionProvider/createGoogleConnectionProvider.test.ts
// Google の提供元の項目の検査(外部通信なし): 宣言・認可の URL(nonce・PKCE)・交換の断りと障害・設定が無ければ出ない。
// - 確かめる: 手元のサーバーがトークンの窓口と JWKS(RS256 の公開鍵)を出し、RS256 で署名した ID トークンが通って身元を返す
//   (iss は https://accounts.google.com と accounts.google.com の両方、身元の発行元はいつも https://accounts.google.com)
// - 断る: aud・nonce の違い・期限切れは AuthCredentialRejectedError(原因は拒んだ理由)
// 実行: pnpm test src/lib/google/connectionProvider/createGoogleConnectionProvider.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { after, afterEach, before, test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { exportJWK, generateKeyPair, SignJWT, type KeyLike } from "jose";

import type { GoogleConnectionEndpoints } from "./createGoogleConnectionProvider";

let createGoogleConnectionProvider: typeof import("./createGoogleConnectionProvider").createGoogleConnectionProvider;
let AuthCredentialRejectedError: typeof import("@/lib/authBackend/server").AuthCredentialRejectedError;

const CLIENT_ID = "cid.apps.googleusercontent.com";
const CLIENT_SECRET = "secret-1";

let server: Server;
let endpoints: GoogleConnectionEndpoints;
/** ID トークンに署名する RS256 の秘密鍵(公開の半分を JWKS で出す) */
let signingKey: KeyLike;
let jwks: { keys: Record<string, unknown>[] };

/** トークンの窓口の次の応答と、受けた要求の本文 */
const tokenEndpoint = {
  status: 200,
  body: {} as Record<string, unknown>,
  received: null as URLSearchParams | null,
};

const now = () => Math.floor(Date.now() / 1000);

async function idToken(overrides: Record<string, unknown> = {}): Promise<string> {
  const claims: Record<string, unknown> = {
    iss: "https://accounts.google.com",
    sub: "1098765432",
    aud: CLIENT_ID,
    iat: now() - 5,
    exp: now() + 600,
    nonce: "nonce-1",
    email: "hanako@example.com",
    email_verified: true,
    name: "はなこ",
    picture: "https://lh3.googleusercontent.com/a/photo",
    ...overrides,
  };
  for (const key of Object.keys(claims)) if (claims[key] === undefined) delete claims[key];
  return new SignJWT(claims).setProtectedHeader({ alg: "RS256", kid: "k1" }).sign(signingKey);
}

before(async () => {
  ({ createGoogleConnectionProvider } = await import("./createGoogleConnectionProvider"));
  ({ AuthCredentialRejectedError } = await import("@/lib/authBackend/server"));

  const pair = await generateKeyPair("RS256");
  signingKey = pair.privateKey;
  jwks = { keys: [{ ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "RS256", use: "sig" }] };

  server = createServer((req, res) => {
    if (req.url === "/jwks") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(jwks));
      return;
    }
    if (req.url === "/token" && req.method === "POST") {
      let raw = "";
      req.on("data", (chunk) => (raw += chunk));
      req.on("end", () => {
        tokenEndpoint.received = new URLSearchParams(raw);
        res.writeHead(tokenEndpoint.status, { "Content-Type": "application/json" });
        res.end(JSON.stringify(tokenEndpoint.body));
      });
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  endpoints = { authorize: `${base}/authorize`, token: `${base}/token`, jwks: `${base}/jwks` };
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const providerOf = (configured = true) =>
  createGoogleConnectionProvider({ client: { clientId: () => (configured ? "cid" : undefined), clientSecret: () => "secret" } });
const input = { code: "code-1", nonce: "n", redirectUri: "https://app.example/cb", codeVerifier: "verifier-1", uses: ["login"] };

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
  const url = new URL(await providerOf().start.authorizationUrl("st", "nonce-1", input.redirectUri, "ch", providerOf().buildRequest("login")));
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

/** 手元の窓口に向けた項目(交換と JWKS は手元のサーバー) */
const localProvider = () =>
  createGoogleConnectionProvider({ client: { clientId: () => CLIENT_ID, clientSecret: () => CLIENT_SECRET }, endpoints });
const verifyInput = { code: "code-9", nonce: "nonce-1", redirectUri: "https://app.example/api/auth/connections/google/callback", codeVerifier: "verifier-9", uses: ["login"] };

test("確かめる: code・code_verifier・秘密で交換し、RS256 の ID トークンを JWKS で検証して身元を返す(画像は取らない)", async () => {
  // 時刻は 1 回だけ読む(2 回読むと秒の境目で 1 ずれる)
  const authTime = now() - 30;
  tokenEndpoint.status = 200;
  tokenEndpoint.body = { id_token: await idToken({ auth_time: authTime }), access_token: "at" };
  const identity = await localProvider().verify(verifyInput);

  const form = tokenEndpoint.received;
  assert.equal(form?.get("grant_type"), "authorization_code");
  assert.equal(form?.get("code"), "code-9");
  assert.equal(form?.get("code_verifier"), "verifier-9");
  assert.equal(form?.get("client_id"), CLIENT_ID);
  assert.equal(form?.get("client_secret"), CLIENT_SECRET);
  assert.equal(form?.get("redirect_uri"), verifyInput.redirectUri);

  assert.equal(identity.issuer, "https://accounts.google.com");
  assert.equal(identity.subject, "1098765432");
  assert.equal(identity.email, "hanako@example.com");
  assert.equal(identity.emailVerified, true);
  assert.equal(identity.displayName, "はなこ");
  assert.equal(identity.authTime, authTime);
  assert.deepEqual(identity.received, { name: "はなこ" });
  assert.equal(identity.grantedScopes, null);
  assert.deepEqual(identity.keys, []);
  assert.ok(!JSON.stringify(identity).includes("googleusercontent"), "画像の URL を持たない");
});

test("確かめる: iss が accounts.google.com でも通り、身元の発行元は https://accounts.google.com。auth_time が無ければ iat", async () => {
  const iat = now() - 7;
  tokenEndpoint.status = 200;
  tokenEndpoint.body = { id_token: await idToken({ iss: "accounts.google.com", iat, email_verified: false, name: undefined }) };
  const identity = await localProvider().verify(verifyInput);
  assert.equal(identity.issuer, "https://accounts.google.com");
  assert.equal(identity.authTime, iat);
  assert.equal(identity.emailVerified, false);
  assert.equal(identity.displayName, null);
  assert.deepEqual(identity.received, {});
});

test("断る: aud・nonce の違い・期限切れは AuthCredentialRejectedError(原因は拒んだ理由)", async () => {
  const cases: { claims: Record<string, unknown>; reason: string }[] = [
    { claims: { aud: "other-client" }, reason: "audience" },
    { claims: { nonce: "nonce-other" }, reason: "nonce" },
    { claims: { iat: now() - 3600, exp: now() - 600 }, reason: "expired" },
  ];
  for (const { claims, reason } of cases) {
    tokenEndpoint.status = 200;
    tokenEndpoint.body = { id_token: await idToken(claims) };
    await assert.rejects(
      localProvider().verify(verifyInput),
      (error: unknown) => error instanceof AuthCredentialRejectedError && (error as Error & { cause?: { reason?: string } }).cause?.reason === reason,
      reason,
    );
  }
});
