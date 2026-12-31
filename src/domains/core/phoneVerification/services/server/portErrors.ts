// src/domains/core/phoneVerification/services/server/portErrors.ts
// 口 phoneVerification の誤り → 呼び手に返す誤り。利用者に理由を言えるのは口の名前つきの誤りだけで、障害は 500 のまま隠さない

import { BackendNoneSelectedError } from "@/lib/backends";
import { DomainError, isBackendNotConfiguredError } from "@/lib/errors";
import {
  PhoneVerificationFailedError,
  PhoneVerificationRateLimitedError,
  PhoneVerificationRejectedError,
  PhoneVerificationUnsupportedError,
} from "@/lib/phoneVerificationBackend/server";

import { PHONE_VERIFICATION_TEXTS } from "../../constants/texts";

/** 提供元の障害。提供元の誤りの文には番号・トークンが入りうるので、操作と誤りの名前だけを持つ(cause も付けない) */
export class PhoneVerificationOutageError extends Error {
  constructor(operation: string, errorName: string) {
    super(`phone verification ${operation} failed: ${errorName}`);
    this.name = "PhoneVerificationOutageError";
  }
}

/** 記録に書ける誤りの名前(提供元の誤りの code か、誤りの型の名前) */
export function errorNameOf(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === "string") return code;
  return error instanceof Error ? error.name : "unknown";
}

const unavailable = () => new DomainError(PHONE_VERIFICATION_TEXTS.unavailable, { status: 503 });

export function toCallerError(error: unknown, operation: "start" | "confirm"): Error {
  if (error instanceof PhoneVerificationRejectedError) {
    return new DomainError(PHONE_VERIFICATION_TEXTS[error.reason], { status: 400 });
  }
  if (error instanceof PhoneVerificationRateLimitedError) {
    return new DomainError(PHONE_VERIFICATION_TEXTS.rateLimited, { status: 429 });
  }
  if (error instanceof PhoneVerificationFailedError) {
    if (error.reason === "unavailable") return unavailable();
    if (error.reason !== "network") return new DomainError(PHONE_VERIFICATION_TEXTS[error.reason], { status: 400 });
  }
  if (error instanceof PhoneVerificationUnsupportedError) {
    // サーバーと画面の実装の食い違い(設定の誤り)か、手で作った証し
    console.warn("[phoneVerification] unsupported by the selected implementation", {
      implementation: error.implementation,
      operation: error.operation,
    });
    return unavailable();
  }
  // 選択表で none(使わない)
  if (error instanceof BackendNoneSelectedError) return unavailable();
  // 選んだ実装に設定が無い: Factory が 500 と code に写す(文に利用者の値は入らない)
  if (isBackendNotConfiguredError(error)) return error;
  return new PhoneVerificationOutageError(operation, errorNameOf(error));
}
