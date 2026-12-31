// src/lib/phoneVerificationBackend/errors.ts
// 口の操作が投げる事実の誤り。利用者への文言・状態コードは呼び手のドメインが決める。誤りの文に番号・コード・トークンを入れない

/** 証しが通らない理由。invalid = 誤り・壊れた証し・扱えない手段 / expired = 期限切れ(送り直す) / mismatch = 別の番号・別の人の証し */
export type PhoneVerificationRejectedReason = "invalid" | "expired" | "mismatch";

/** 証し(コード・トークン)が通らない */
export class PhoneVerificationRejectedError extends Error {
  readonly reason: PhoneVerificationRejectedReason;

  constructor(reason: PhoneVerificationRejectedReason, options?: { cause?: unknown }) {
    super(`phone verification rejected: ${reason}`, options);
    this.name = "PhoneVerificationRejectedError";
    this.reason = reason;
  }
}

/** 送る・試す回数が上限を超えた。retryAt = また試せる時刻、null = 提供元が教えない */
export class PhoneVerificationRateLimitedError extends Error {
  readonly retryAt: Date | null;

  constructor(retryAt: Date | null, options?: { cause?: unknown }) {
    super("phone verification rate limited", options);
    this.name = "PhoneVerificationRateLimitedError";
    this.retryAt = retryAt;
  }
}

/** 選んだ実装が扱わない証し・始め方(サーバーと画面の実装の食い違いを含む) */
export class PhoneVerificationUnsupportedError extends Error {
  readonly implementation: string;
  readonly operation: string;

  constructor(implementation: string, operation: string) {
    super(`phone verification implementation "${implementation}" does not support ${operation}`);
    this.name = "PhoneVerificationUnsupportedError";
    this.implementation = implementation;
    this.operation = operation;
  }
}
