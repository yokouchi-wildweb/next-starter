// src/lib/oidcVerify/errors.ts
// ID トークンの検証の誤り(事実だけ。何の状態で返すかは呼び手が決める: core/lib facts_not_policy)

/** 拒んだ理由 */
export type OidcRejectReason =
  /** 署名が合わない・合う鍵が無い・許さない方式 */
  | "signature"
  /** iss が違う */
  | "issuer"
  /** aud が違う */
  | "audience"
  /** 期限切れ(exp)・認証時刻が古すぎる(maxAgeSeconds) */
  | "expired"
  /** nonce が違う・無い */
  | "nonce"
  /** ほかのクレームの誤り(nbf・iat の未来・sub が無いなど) */
  | "claims"
  /** JWT の形が崩れている */
  | "malformed";

/** トークンを拒んだ(提供元が出した正しいトークンではない、または条件に合わない) */
export class OidcTokenRejectedError extends Error {
  readonly reason: OidcRejectReason;

  constructor(reason: OidcRejectReason, options?: { cause?: unknown }) {
    super(`oidc id token rejected: ${reason}`, options);
    this.name = "OidcTokenRejectedError";
    this.reason = reason;
  }
}

/** 公開鍵の一覧(JWKS)に届かない・読めない(時間切れ・200 以外・JSON でない・通信の誤り)。トークンの良し悪しは分からない */
export class OidcJwksUnreachableError extends Error {
  constructor(options?: { cause?: unknown }) {
    super("oidc jwks unreachable", options);
    this.name = "OidcJwksUnreachableError";
  }
}
