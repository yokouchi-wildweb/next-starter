// src/lib/oidcVerify/verifyIdToken.test.ts
//
// ID トークンの検証の検査(通信なし: 手元で作った鍵の組と createLocalJWKSet)。
// - 正しいトークン → sub・email・emailVerified・authTime・claims
// - iss / aud の違い・期限切れ・nbf の未来(ずれの外は拒む、内は通す)・nonce の違い / 無い・別の鍵の署名・形の崩れ・古すぎる auth_time → 理由つきで拒む
// - 鍵の一覧に届かない(時間切れ・通信の誤り)→ OidcJwksUnreachableError
// - 同じ URI の鍵の一覧は同じ物(作るだけでは取りに行かない)
// - 共有鍵の入口(verifyIdTokenWithSecret、HS256): 正しい・秘密の違い・aud の違い・nonce の違い・期限切れ、非対称のトークンは拒む、
//   JWKS の入口は HS のトークンを拒む、空の秘密は投げる
// 実行: pnpm test src/lib/oidcVerify/verifyIdToken.test.ts
import { before, test } from "node:test";
import assert from "node:assert/strict";

import { createLocalJWKSet, errors, exportJWK, generateKeyPair, SignJWT, type JWTVerifyGetKey, type KeyLike } from "jose";

import { OidcJwksUnreachableError, OidcTokenRejectedError } from "./errors";
import { remoteKeySetFor, verifyIdTokenWithSecret, verifyWithKeySet } from "./verifyIdToken";

const ISSUER = "https://issuer.example";
const AUDIENCE = "client-1";
const options = { issuer: ISSUER, audience: AUDIENCE };

let privateKey: KeyLike;
let otherPrivateKey: KeyLike;
let keySet: JWTVerifyGetKey;

before(async () => {
  const pair = await generateKeyPair("RS256");
  privateKey = pair.privateKey;
  otherPrivateKey = (await generateKeyPair("RS256")).privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "RS256" };
  keySet = createLocalJWKSet({ keys: [jwk] });
});

const now = () => Math.floor(Date.now() / 1000);

async function sign(claims: Record<string, unknown> = {}, opts: { key?: KeyLike; exp?: number; iat?: number; nbf?: number } = {}) {
  const jwt = new SignJWT({ email: "a@example.com", email_verified: true, auth_time: now() - 10, ...claims })
    .setProtectedHeader({ alg: "RS256", kid: "k1" })
    .setIssuer((claims.iss as string) ?? ISSUER)
    .setAudience((claims.aud as string) ?? AUDIENCE)
    .setSubject("user-1")
    .setIssuedAt(opts.iat ?? now())
    .setExpirationTime(opts.exp ?? now() + 300);
  if (opts.nbf !== undefined) jwt.setNotBefore(opts.nbf);
  return jwt.sign(opts.key ?? privateKey);
}

const rejected = (reason: string) => (error: unknown) => error instanceof OidcTokenRejectedError && error.reason === reason;

test("正しいトークン → 中身", async () => {
  const result = await verifyWithKeySet(keySet, await sign({ nonce: "n1" }), { ...options, nonce: "n1" });
  assert.equal(result.sub, "user-1");
  assert.equal(result.email, "a@example.com");
  assert.equal(result.emailVerified, true);
  assert.equal(typeof result.authTime, "number");
  assert.equal(result.claims.iss, ISSUER);
  const plain = await verifyWithKeySet(keySet, await sign({ email: undefined, email_verified: "true", auth_time: undefined }), options);
  assert.equal(plain.email, null);
  assert.equal(plain.emailVerified, false);
  assert.equal(plain.authTime, null);
});

test("iss・aud の違い、期限切れは理由つきで拒む", async () => {
  await assert.rejects(verifyWithKeySet(keySet, await sign({ iss: "https://other.example" }), options), rejected("issuer"));
  await assert.rejects(verifyWithKeySet(keySet, await sign({ aud: "client-2" }), options), rejected("audience"));
  await assert.rejects(verifyWithKeySet(keySet, await sign({}, { iat: now() - 1000, exp: now() - 120 }), options), rejected("expired"));
});

test("時計のずれ: nbf の未来はずれの外なら拒み、内なら通す", async () => {
  await assert.rejects(verifyWithKeySet(keySet, await sign({}, { nbf: now() + 600 }), options), rejected("claims"));
  await verifyWithKeySet(keySet, await sign({}, { nbf: now() + 30 }), options);
  await verifyWithKeySet(keySet, await sign({}, { iat: now() - 400, exp: now() - 30 }), { ...options, clockTolerance: 60 });
});

test("nonce の違い・無いは拒む、渡さなければ見ない", async () => {
  await assert.rejects(verifyWithKeySet(keySet, await sign({ nonce: "n2" }), { ...options, nonce: "n1" }), rejected("nonce"));
  await assert.rejects(verifyWithKeySet(keySet, await sign(), { ...options, nonce: "n1" }), rejected("nonce"));
  await verifyWithKeySet(keySet, await sign({ nonce: "n2" }), options);
});

test("別の鍵の署名・形の崩れ・古すぎる auth_time は拒む", async () => {
  await assert.rejects(verifyWithKeySet(keySet, await sign({}, { key: otherPrivateKey }), options), rejected("signature"));
  await assert.rejects(verifyWithKeySet(keySet, "not-a-jwt", options), rejected("malformed"));
  await assert.rejects(verifyWithKeySet(keySet, await sign({ auth_time: now() - 3600 }), { ...options, maxAgeSeconds: 600 }), rejected("expired"));
  await assert.rejects(verifyWithKeySet(keySet, await sign({ auth_time: undefined }), { ...options, maxAgeSeconds: 600 }), rejected("expired"));
  await verifyWithKeySet(keySet, await sign({ auth_time: now() - 100 }), { ...options, maxAgeSeconds: 600 });
});

test("鍵の一覧に届かない(時間切れ・通信の誤り)→ OidcJwksUnreachableError", async () => {
  const token = await sign();
  const timeout: JWTVerifyGetKey = async () => {
    throw new errors.JWKSTimeout();
  };
  const socket: JWTVerifyGetKey = async () => {
    throw Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" });
  };
  await assert.rejects(verifyWithKeySet(timeout, token, options), OidcJwksUnreachableError);
  await assert.rejects(verifyWithKeySet(socket, token, options), OidcJwksUnreachableError);
});

test("同じ URI の鍵の一覧は同じ物、違う URI は別(作るだけでは取りに行かない)", () => {
  const a = remoteKeySetFor("https://issuer.example/jwks");
  assert.equal(remoteKeySetFor("https://issuer.example/jwks"), a);
  assert.notEqual(remoteKeySetFor("https://other.example/jwks"), a);
});

// ---- 共有鍵の入口(HS256、LINE ログインのウェブのフロー) ----

const SECRET = "channel-secret-1";
const secretOptions = { ...options, sharedSecret: SECRET };

async function signHs(claims: Record<string, unknown> = {}, opts: { secret?: string; exp?: number; iat?: number } = {}) {
  return new SignJWT({ nonce: "n1", ...claims })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer((claims.iss as string) ?? ISSUER)
    .setAudience((claims.aud as string) ?? AUDIENCE)
    .setSubject("user-1")
    .setIssuedAt(opts.iat ?? now())
    .setExpirationTime(opts.exp ?? now() + 300)
    .sign(new TextEncoder().encode(opts.secret ?? SECRET));
}

test("共有鍵: 正しいトークン → 中身、秘密・aud・nonce の違いと期限切れは理由つきで拒む", async () => {
  const result = await verifyIdTokenWithSecret(await signHs(), { ...secretOptions, nonce: "n1" });
  assert.equal(result.sub, "user-1");
  assert.equal(result.claims.iss, ISSUER);
  await assert.rejects(verifyIdTokenWithSecret(await signHs({}, { secret: "other-secret" }), secretOptions), rejected("signature"));
  await assert.rejects(verifyIdTokenWithSecret(await signHs({ aud: "client-2" }), secretOptions), rejected("audience"));
  await assert.rejects(verifyIdTokenWithSecret(await signHs({ nonce: "n2" }), { ...secretOptions, nonce: "n1" }), rejected("nonce"));
  await assert.rejects(verifyIdTokenWithSecret(await signHs({}, { iat: now() - 1000, exp: now() - 120 }), secretOptions), rejected("expired"));
});

test("入口は方式を混ぜない: 共有鍵の入口は非対称のトークンを、JWKS の入口は HS のトークンを拒む。空の秘密は投げる", async () => {
  await assert.rejects(verifyIdTokenWithSecret(await sign(), secretOptions), rejected("signature"));
  await assert.rejects(verifyWithKeySet(keySet, await signHs(), options), rejected("signature"));
  assert.throws(() => verifyIdTokenWithSecret("x", { ...options, sharedSecret: "" }), /共有鍵が空/);
});
