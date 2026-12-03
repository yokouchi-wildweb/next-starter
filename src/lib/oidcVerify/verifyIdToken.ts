// src/lib/oidcVerify/verifyIdToken.ts
//
// OIDC の ID トークンを提供元の公開鍵の一覧(リモートの JWKS)で検証する。ドメインを知らない(依存は npm の jose だけ)。
// - 鍵の一覧: jose の createRemoteJWKSet を URI ごとに 1 つ作って覚える(取りに行くのは最初の検証の時。jose が中で鍵を覚え、
//   知らない kid の時だけ間を空けて取り直す)
// - 確かめる物: 署名(非対称の方式だけ)・iss・aud・exp / nbf / iat(許す時計のずれ clockTolerance)・sub・nonce(渡した時)・
//   認証時刻 auth_time の古さ(maxAgeSeconds を渡した時)
// - 誤り: 拒んだ = OidcTokenRejectedError(理由つき)、鍵の一覧に届かない = OidcJwksUnreachableError

import { createRemoteJWKSet, errors, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from "jose";

import { OidcJwksUnreachableError, OidcTokenRejectedError, type OidcRejectReason } from "./errors";

/** 許す署名の方式(非対称だけ。none・共有鍵の HS は受けない) */
const ALLOWED_ALGORITHMS = ["RS256", "RS384", "RS512", "PS256", "PS384", "PS512", "ES256", "ES384", "ES512", "EdDSA"];

/** 時計のずれの既定(秒) */
const DEFAULT_CLOCK_TOLERANCE_SECONDS = 60;

export type VerifyIdTokenOptions = {
  /** 期待する iss(提供元の発行者の URL そのもの)。書き方が揺れる提供元(Google の https:// の有無)は並びで渡す(どれか 1 つと同じなら通す) */
  issuer: string | readonly string[];
  /** 期待する aud(提供元に登録したクライアント ID) */
  audience: string;
  /** 提供元の公開鍵の一覧の URI(openid-configuration の jwks_uri) */
  jwksUri: string;
  /** 認可の要求で送った nonce。渡せばトークンの nonce と同じであること(無ければ拒む) */
  nonce?: string;
  /** 許す時計のずれ(秒、既定 60) */
  clockTolerance?: number;
  /** 認証時刻(auth_time)の古さの上限(秒)。渡せば auth_time が要る */
  maxAgeSeconds?: number;
};

export type VerifiedIdToken = {
  /** 提供元の中の利用者の id */
  sub: string;
  email: string | null;
  /** email_verified が true の時だけ true */
  emailVerified: boolean;
  /** 認証時刻(秒)。無ければ null */
  authTime: number | null;
  /** 検証したクレームの全部 */
  claims: JWTPayload;
};

/** URI ごとの鍵の一覧(作るだけでは取りに行かない) */
const remoteKeySets = new Map<string, JWTVerifyGetKey>();

/** URI の鍵の一覧(同じ URI なら同じ物) */
export function remoteKeySetFor(jwksUri: string): JWTVerifyGetKey {
  let keySet = remoteKeySets.get(jwksUri);
  if (!keySet) {
    keySet = createRemoteJWKSet(new URL(jwksUri));
    remoteKeySets.set(jwksUri, keySet);
  }
  return keySet;
}

/** ID トークンを検証して中身を返す。拒めば OidcTokenRejectedError、鍵の一覧に届かなければ OidcJwksUnreachableError */
export function verifyIdToken(token: string, options: VerifyIdTokenOptions): Promise<VerifiedIdToken> {
  return verifyWithKeySet(remoteKeySetFor(options.jwksUri), token, options);
}

/** 鍵の一覧を受ける芯(テストは手元の鍵の一覧を渡す) */
export async function verifyWithKeySet(
  keySet: JWTVerifyGetKey,
  token: string,
  options: Omit<VerifyIdTokenOptions, "jwksUri">,
): Promise<VerifiedIdToken> {
  const clockTolerance = options.clockTolerance ?? DEFAULT_CLOCK_TOLERANCE_SECONDS;
  let payload: JWTPayload;
  try {
    ({ payload } = await jwtVerify(token, keySet, {
      issuer: typeof options.issuer === "string" ? options.issuer : [...options.issuer],
      audience: options.audience,
      clockTolerance,
      algorithms: ALLOWED_ALGORITHMS,
      requiredClaims: ["sub", "exp", "iat"],
    }));
  } catch (error) {
    throw toVerifyError(error);
  }

  if (options.nonce !== undefined && payload.nonce !== options.nonce) {
    throw new OidcTokenRejectedError("nonce");
  }

  const authTime = typeof payload.auth_time === "number" ? payload.auth_time : null;
  if (options.maxAgeSeconds !== undefined) {
    const nowSeconds = Math.floor(Date.now() / 1000);
    if (authTime === null || nowSeconds - authTime > options.maxAgeSeconds + clockTolerance) {
      throw new OidcTokenRejectedError("expired");
    }
  }

  return {
    sub: payload.sub as string,
    email: typeof payload.email === "string" ? payload.email : null,
    emailVerified: payload.email_verified === true,
    authTime,
    claims: payload,
  };
}

/** jose の誤りを 2 つの型へ */
function toVerifyError(error: unknown): Error {
  if (error instanceof errors.JWTExpired) return new OidcTokenRejectedError("expired", { cause: error });
  if (error instanceof errors.JWTClaimValidationFailed) {
    const reason: OidcRejectReason = error.claim === "iss" ? "issuer" : error.claim === "aud" ? "audience" : "claims";
    return new OidcTokenRejectedError(reason, { cause: error });
  }
  if (
    error instanceof errors.JWSSignatureVerificationFailed ||
    error instanceof errors.JWKSNoMatchingKey ||
    error instanceof errors.JWKSMultipleMatchingKeys ||
    error instanceof errors.JOSEAlgNotAllowed
  ) {
    return new OidcTokenRejectedError("signature", { cause: error });
  }
  if (error instanceof errors.JWSInvalid || error instanceof errors.JWTInvalid || error instanceof errors.JOSENotSupported) {
    return new OidcTokenRejectedError("malformed", { cause: error });
  }
  // 鍵の一覧を取る所の誤り: 時間切れ・200 以外 / JSON でない(JOSEError の汎用)・一覧の形の誤り・通信の誤り(jose の外の Error)
  return new OidcJwksUnreachableError({ cause: error });
}
