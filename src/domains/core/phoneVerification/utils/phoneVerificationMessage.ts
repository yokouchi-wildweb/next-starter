// src/domains/core/phoneVerification/utils/phoneVerificationMessage.ts

import { isBackendNotConfiguredError, isHttpError } from "@/lib/errors";
import {
  PhoneVerificationFailedError,
  PhoneVerificationRateLimitedError,
  PhoneVerificationRejectedError,
  PhoneVerificationUnsupportedError,
} from "@/lib/phoneVerificationBackend/client";

import { PHONE_VERIFICATION_TEXTS } from "../constants/texts";

/**
 * 電話番号の確認の失敗 → 画面に出す文。
 * - 自分の API の断り(400 番台と 503): サーバーの文
 * - 画面の側の口の失敗: 中立な理由で文言の表を引く(none を選んでいる・設定が無い時は unavailable)
 * - ほか(サーバーの障害・応答なし・知らない誤り): fallback
 */
export function phoneVerificationMessage(error: unknown, fallback: string): string {
  if (isHttpError(error)) {
    const refused = error.status !== undefined && (error.status < 500 || error.status === 503);
    return refused && !error.isFallbackMessage ? error.message : fallback;
  }
  if (error instanceof PhoneVerificationRejectedError || error instanceof PhoneVerificationFailedError) {
    return PHONE_VERIFICATION_TEXTS[error.reason];
  }
  if (error instanceof PhoneVerificationRateLimitedError) return PHONE_VERIFICATION_TEXTS.rateLimited;
  if (error instanceof PhoneVerificationUnsupportedError || isBackendNotConfiguredError(error)) return PHONE_VERIFICATION_TEXTS.unavailable;
  return fallback;
}
