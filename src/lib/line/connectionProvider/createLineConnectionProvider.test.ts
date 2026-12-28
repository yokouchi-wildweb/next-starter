// src/lib/line/connectionProvider/createLineConnectionProvider.test.ts
//
// LINE ログインの項目の検査(LINE には出ない)。手元の HTTP サーバー(127.0.0.1)がトークンの窓口を出し、項目の窓口をそこへ向ける。
// ID トークンはウェブのフローと同じ HS256 + チャネルシークレットで作り、検証は本物の src/lib/oidcVerify(共有鍵の入口)を通る。
// - 認可の URL: client_id・redirect_uri・state・nonce・scope・PKCE の S256
// - 確かめる: 交換に code・code_verifier・秘密を送る / 身元(sub・email・name・認証時刻 = auth_time、無ければ iat)
// - 断る: aud・nonce・iss の違い・別の秘密の署名・ES256 のトークン(SDK・LIFF の方式)・期限切れ、交換の 400、id_token の無い応答
//   = AuthCredentialRejectedError(交換の 400 の原因は状態と誤りのコードだけ)/ 交換の 500 はそのまま
// - 設定: チャネルの ID か秘密が無ければ isConfigured が false
// 実行: pnpm test src/lib/line/connectionProvider/createLineConnectionProvider.test.ts
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { generateKeyPair, SignJWT, type KeyLike } from "jose";

import { AuthCredentialRejectedError } from "@/lib/authBackend/server";

import { createLineConnectionProvider, LINE_FRIEND_RECEIVED_KEY, LINE_TOKEN_ISSUER, lineIssuerOf, type LineLoginEndpoints } from "./createLineConnectionProvider";

const CHANNEL_ID = "1234567890";
const CHANNEL_SECRET = "secret-1";
const PROVIDER_ID = "1650000000";

let server: Server;
let endpoints: LineLoginEndpoints;
/** ES256 の鍵(SDK・LIFF の方式のトークン = ウェブのフローでは拒む物) */
let es256Key: KeyLike;

/** トークンの窓口の次の応答と、受けた要求の本文 */
const tokenEndpoint = {
  status: 200,
  body: {} as Record<string, unknown>,
  received: null as URLSearchParams | null,
};

const now = () => Math.floor(Date.now() / 1000);

async function idToken(overrides: Record<string, unknown> = {}, sign: { secret?: string; es256?: boolean } = {}): Promise<string> {
  const claims: Record<string, unknown> = {
    iss: LINE_TOKEN_ISSUER,
    sub: "U1234",
    aud: CHANNEL_ID,
    iat: now() - 5,
    exp: now() + 600,
    nonce: "nonce-1",
    name: "はなこ",
    email: "hanako@example.com",
    ...overrides,
  };
  for (const key of Object.keys(claims)) if (claims[key] === undefined) delete claims[key];
  if (sign.es256) return new SignJWT(claims).setProtectedHeader({ alg: "ES256", kid: "k1" }).sign(es256Key);
  return new SignJWT(claims).setProtectedHeader({ alg: "HS256" }).sign(new TextEncoder().encode(sign.secret ?? CHANNEL_SECRET));
}

before(async () => {
  es256Key = (await generateKeyPair("ES256")).privateKey;

  server = createServer((req, res) => {
    if (req.url === "/friendship") {
      friendship.auth = req.headers.authorization ?? null;
      res.writeHead(friendship.status, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ friendFlag: friendship.flag }));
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
  endpoints = { authorize: `${base}/authorize`, token: `${base}/token`, friendship: `${base}/friendship` };
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

/** 友だちの状態の窓口(用途 notify の確かめだけが読む) */
const friendship = { status: 200, flag: true, auth: null as string | null };

beforeEach(() => {
  friendship.status = 200;
  friendship.flag = true;
  friendship.auth = null;
  tokenEndpoint.status = 200;
  tokenEndpoint.body = {};
  tokenEndpoint.received = null;
});

const methodOf = (
  channel: { id?: string; secret?: string; provider?: string } = { id: CHANNEL_ID, secret: CHANNEL_SECRET, provider: PROVIDER_ID },
) =>
  createLineConnectionProvider({
    channel: { channelId: () => channel.id, channelSecret: () => channel.secret, providerId: () => channel.provider },
    endpoints,
  });

const verifyInput = { code: "code-1", nonce: "nonce-1", redirectUri: "https://app.example/api/auth/connections/line/callback", codeVerifier: "verifier-1", uses: ["login"] };

const rejected = (error: unknown) => error instanceof AuthCredentialRejectedError;

test("認可の URL: client_id・redirect_uri・state・nonce・scope・PKCE の S256", async () => {
  const method = methodOf();
  assert.equal(method.issuer, "https://access.line.me#provider=1650000000");
  assert.equal(method.label, "LINE");
  const url = new URL(await method.start.authorizationUrl("state-1", "nonce-1", verifyInput.redirectUri, "challenge-1", method.buildRequest("login")));
  assert.equal(`${url.origin}${url.pathname}`, endpoints.authorize);
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    response_type: "code",
    client_id: CHANNEL_ID,
    redirect_uri: verifyInput.redirectUri,
    state: "state-1",
    scope: "openid profile email",
    nonce: "nonce-1",
    code_challenge: "challenge-1",
    code_challenge_method: "S256",
  });
});

test("宣言: 証し oidc・用途 login と notify・鍵なし・LINE の中のブラウザで使える。notify は友だち追加の bot_prompt(既定 aggressive)", async () => {
  const provider = methodOf();
  assert.deepEqual(provider.proof, { kind: "oidc" });
  assert.deepEqual(provider.uses, ["login", "notify"]);
  assert.deepEqual(provider.keySlots, []);
  assert.equal(provider.inAppBrowserUsable, true);
  const url = new URL(await provider.start.authorizationUrl("state-1", "nonce-1", verifyInput.redirectUri, "challenge-1", provider.buildRequest("notify")));
  assert.equal(url.searchParams.get("scope"), "openid profile");
  assert.equal(url.searchParams.get("bot_prompt"), "aggressive");
  assert.throws(() => provider.buildRequest("api"), /用途 api/);
});

test("確かめる: code・code_verifier・秘密で交換し、ID トークンをチャネルシークレット(HS256)で検証して身元を返す(認証時刻は auth_time)", async () => {
  tokenEndpoint.body = { access_token: "a", id_token: await idToken({ auth_time: now() - 30 }) };
  const identity = await methodOf().verify(verifyInput);
  assert.deepEqual(Object.fromEntries(tokenEndpoint.received ?? []), {
    grant_type: "authorization_code",
    code: "code-1",
    redirect_uri: verifyInput.redirectUri,
    client_id: CHANNEL_ID,
    client_secret: CHANNEL_SECRET,
    code_verifier: "verifier-1",
  });
  assert.equal(identity.issuer, lineIssuerOf(PROVIDER_ID));
  assert.equal(identity.subject, "U1234");
  assert.equal(identity.email, "hanako@example.com");
  assert.equal(identity.emailVerified, false);
  assert.equal(identity.displayName, "はなこ");
  assert.ok(identity.authTime !== null && identity.authTime <= now() - 29);
  assert.deepEqual(identity.received, { name: "はなこ" });
  assert.deepEqual(identity.keys, []);
});

test("確かめる: auth_time が無ければ iat、name・email が無ければ null", async () => {
  const iat = now() - 7;
  tokenEndpoint.body = { id_token: await idToken({ iat, name: undefined, email: undefined }) };
  const identity = await methodOf().verify(verifyInput);
  assert.equal(identity.authTime, iat);
  assert.equal(identity.displayName, null);
  assert.equal(identity.email, null);
});

test("断る: aud・nonce・iss の違い・期限切れは AuthCredentialRejectedError(原因は拒んだ理由)", async () => {
  const cases: Array<[Record<string, unknown>, string]> = [
    [{ aud: "other-channel" }, "audience"],
    [{ nonce: "other-nonce" }, "nonce"],
    [{ iss: "https://other.example" }, "issuer"],
    [{ iat: now() - 1000, exp: now() - 120 }, "expired"],
  ];
  for (const [overrides, reason] of cases) {
    tokenEndpoint.body = { id_token: await idToken(overrides) };
    await assert.rejects(methodOf().verify(verifyInput), (error: unknown) => rejected(error) && (error as Error & { cause?: { reason?: string } }).cause?.reason === reason, reason);
  }
});

test("断る: 別の秘密の署名・ES256 のトークン(SDK・LIFF の方式)はウェブのフローでは通さない(signature)", async () => {
  for (const sign of [{ secret: "other-secret" }, { es256: true }]) {
    tokenEndpoint.body = { id_token: await idToken({}, sign) };
    await assert.rejects(methodOf().verify(verifyInput), (error: unknown) => rejected(error) && (error as Error & { cause?: { reason?: string } }).cause?.reason === "signature", JSON.stringify(sign));
  }
});

test("断る: 交換の 400・id_token の無い応答は AuthCredentialRejectedError、500 はそのまま", async () => {
  tokenEndpoint.status = 400;
  tokenEndpoint.body = { error: "invalid_grant", error_description: "code is invalid" };
  await assert.rejects(
    methodOf().verify(verifyInput),
    (error: unknown) => rejected(error) && String((error as Error & { cause?: Error }).cause?.message).endsWith(": 400 invalid_grant"),
  );

  tokenEndpoint.status = 200;
  tokenEndpoint.body = { access_token: "a" };
  await assert.rejects(methodOf().verify(verifyInput), rejected);

  tokenEndpoint.status = 500;
  tokenEndpoint.body = {};
  await assert.rejects(methodOf().verify(verifyInput), (error: unknown) => !rejected(error) && /500/.test(String(error)));
});

test("設定: チャネルの ID・秘密・提供者の ID のどれかが無ければ isConfigured が false", () => {
  assert.equal(methodOf().isConfigured?.(), true);
  assert.equal(methodOf({ id: CHANNEL_ID, secret: CHANNEL_SECRET }).isConfigured?.(), false);
  assert.equal(methodOf({ id: CHANNEL_ID }).isConfigured?.(), false);
  assert.equal(methodOf({ secret: CHANNEL_SECRET }).isConfigured?.(), false);
  assert.equal(methodOf({ id: "", secret: CHANNEL_SECRET }).isConfigured?.(), false);
});

test("webhook: messaging を渡した時だけ。秘密と提供者の ID で受け(ログインのチャネルに依らない)、署名を確かめて出来事に解く", async () => {
  const { createHmac } = await import("node:crypto");
  const noLogin = { channelId: () => undefined, channelSecret: () => undefined, providerId: () => PROVIDER_ID };
  assert.equal(createLineConnectionProvider({ channel: noLogin }).webhook, undefined);
  let messagingSecret: string | undefined = "m-secret";
  const item = createLineConnectionProvider({ channel: noLogin, messaging: { channelSecret: () => messagingSecret } });
  assert.equal(item.isConfigured?.(), false);
  assert.equal(item.webhook?.isConfigured?.(), true);
  const body = JSON.stringify({
    destination: "U0",
    events: [{ type: "unfollow", timestamp: 1, source: { type: "user", userId: "U9" }, webhookEventId: "E9", mode: "active", deliveryContext: { isRedelivery: false } }],
  });
  const signed = new Headers({ "x-line-signature": createHmac("SHA256", "m-secret").update(body).digest("base64") });
  assert.equal(item.webhook?.verify(body, signed), true);
  assert.equal(item.webhook?.verify(body, new Headers()), false);
  assert.equal(item.webhook?.verify(`${body} `, signed), false);
  const [event] = item.webhook?.decode(body) ?? [];
  assert.deepEqual([event?.issuer, event?.subject, event?.kind, event?.eventId], [lineIssuerOf(PROVIDER_ID), "U9", "unfollow", "E9"]);
  messagingSecret = undefined;
  assert.equal(item.webhook?.isConfigured?.(), false);
  assert.equal(item.webhook?.verify(body, signed), false);
});

test("確かめる(用途 notify): 交換したアクセストークンで友だちの状態を読み received line:friend で届ける。読めなければ届けない。login は読まない", async () => {
  tokenEndpoint.body = { access_token: "at-1", id_token: await idToken({ auth_time: now() - 30 }) };
  const notify = await methodOf().verify({ ...verifyInput, uses: ["login", "notify"] });
  assert.equal(notify.received[LINE_FRIEND_RECEIVED_KEY], true);
  assert.equal(friendship.auth, "Bearer at-1");

  friendship.flag = false;
  tokenEndpoint.body = { access_token: "at-1", id_token: await idToken({ auth_time: now() - 30 }) };
  assert.equal((await methodOf().verify({ ...verifyInput, uses: ["login", "notify"] })).received[LINE_FRIEND_RECEIVED_KEY], false);

  friendship.status = 500;
  tokenEndpoint.body = { access_token: "at-1", id_token: await idToken({ auth_time: now() - 30 }) };
  assert.equal(LINE_FRIEND_RECEIVED_KEY in (await methodOf().verify({ ...verifyInput, uses: ["login", "notify"] })).received, false);

  friendship.auth = null;
  tokenEndpoint.body = { access_token: "at-1", id_token: await idToken({ auth_time: now() - 30 }) };
  assert.equal(LINE_FRIEND_RECEIVED_KEY in (await methodOf().verify(verifyInput)).received, false);
  assert.equal(friendship.auth, null);
});
