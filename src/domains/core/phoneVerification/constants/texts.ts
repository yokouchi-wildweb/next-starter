// src/domains/core/phoneVerification/constants/texts.ts
// 電話番号の確認の失敗の文言: 口 phoneVerification の中立な理由 → 画面に出す文。サーバーの DomainError と画面のフックが同じ表を引く

import type { PhoneVerificationFailedReason, PhoneVerificationRejectedReason } from "@/lib/phoneVerificationBackend/client";

export type PhoneVerificationTextKey = PhoneVerificationRejectedReason | PhoneVerificationFailedReason | "rateLimited" | "humanCheckExpired";

export const PHONE_VERIFICATION_TEXTS: Record<PhoneVerificationTextKey, string> = {
  // 証しが通らない
  invalid: "認証コードが正しくありません。",
  expired: "認証コードの有効期限が切れました。再送信してください。",
  mismatch: "電話番号が一致しません",
  // 回数の上限
  rateLimited: "リクエストが多すぎます。しばらく経ってからお試しください。",
  // 画面の側の操作の失敗
  invalidNumber: "電話番号の形式が正しくありません。",
  humanCheckFailed: "reCAPTCHAの検証に失敗しました。ページを再読み込みしてお試しください。",
  unavailable: "電話番号認証が現在利用できません。",
  network: "ネットワークエラーが発生しました。接続を確認してください。",
  // 人の確認の有効期限が、コードを送った後に切れた
  humanCheckExpired: "reCAPTCHAの有効期限が切れました。再度お試しください。",
};
