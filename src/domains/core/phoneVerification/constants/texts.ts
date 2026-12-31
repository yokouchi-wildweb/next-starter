// src/domains/core/phoneVerification/constants/texts.ts
// 電話番号の確認の失敗の文言: 口 phoneVerification の中立な理由 → 画面に出す文。サーバーの DomainError と画面のフックが同じ表を引く

import type { PhoneVerificationFailedReason, PhoneVerificationRejectedReason } from "@/lib/phoneVerificationBackend/client";

export type PhoneVerificationTextKey = PhoneVerificationRejectedReason | PhoneVerificationFailedReason | "rateLimited" | "countryNotAllowed" | "humanCheckExpired";

export const PHONE_VERIFICATION_TEXTS: Record<PhoneVerificationTextKey, string> = {
  // 証しが通らない
  invalid: "認証コードが正しくありません。",
  expired: "認証コードの有効期限が切れました。再送信してください。",
  mismatch: "電話番号が一致しません",
  exhausted: "認証コードを入力できる回数を超えました。再送信してください。",
  // 提供元の回数の上限(アプリの上限の断りは下の sendAgainText)
  rateLimited: "リクエストが多すぎます。しばらく経ってからお試しください。",
  // 送ってよい国の番号ではない
  countryNotAllowed: "この国の電話番号には送信できません。",
  // 画面の側の操作の失敗
  invalidNumber: "電話番号の形式が正しくありません。",
  humanCheckFailed: "reCAPTCHAの検証に失敗しました。ページを再読み込みしてお試しください。",
  unavailable: "電話番号認証が現在利用できません。",
  network: "ネットワークエラーが発生しました。接続を確認してください。",
  // 人の確認の有効期限が、コードを送った後に切れた
  humanCheckExpired: "reCAPTCHAの有効期限が切れました。再度お試しください。",
};

/** 次に送れる時までの待ち時間。切り上げるので、言われた時間を待てば送れる(0 とは言わない) */
function waitText(milliseconds: number): string {
  const seconds = Math.max(1, Math.ceil(milliseconds / 1000));
  if (seconds < 60) return `${seconds}秒後`;
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `約${minutes}分後`;
  return `約${Math.ceil(seconds / 3600)}時間後`;
}

/** アプリの間隔・回数の上限で断る時の文。どの上限かは言わない */
export function sendAgainText(sendableAt: Date, now: Date = new Date()): string {
  return `続けて送信できません。${waitText(sendableAt.getTime() - now.getTime())}にもう一度お試しください。`;
}
