// src/lib/phoneVerificationBackend/errors.ts
// 口の操作が投げる事実の誤り。利用者への文言・状態コードは呼び手のドメインが決める。誤りの文に番号・コード・トークンを入れない

/**
 * 証しが通らない理由。invalid = 誤り・壊れた証し・扱えない手段 / expired = 期限切れ・終わったコード(送り直す) / mismatch = 別の番号・別の人の証し /
 * exhausted = 試せる回数を使い切った(正しいコードでも通らない。送り直す)
 */
export type PhoneVerificationRejectedReason = "invalid" | "expired" | "mismatch" | "exhausted";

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

/**
 * 送る・確かめる操作ができなかった理由(証しの正誤ではない)。サーバーから送る形では、サーバーの start が invalidNumber か unavailable を投げる。
 * invalidNumber = 番号の形が正しくない / humanCheckFailed = 人の確認(reCAPTCHA 等)が通らない /
 * unavailable = 使えない(許されていない・設定が無い・部品を読めない・知らない誤り)/ network = 通信の失敗
 */
export type PhoneVerificationFailedReason = "invalidNumber" | "humanCheckFailed" | "unavailable" | "network";

/** 操作の失敗。画面の側では提供元の元の誤りが cause。サーバーから送る形では cause を付けない(業者の誤りの文に番号・コードが入りうる) */
export class PhoneVerificationFailedError extends Error {
  readonly reason: PhoneVerificationFailedReason;

  constructor(reason: PhoneVerificationFailedReason, options?: { cause?: unknown }) {
    super(`phone verification failed: ${reason}`, options);
    this.name = "PhoneVerificationFailedError";
    this.reason = reason;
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
