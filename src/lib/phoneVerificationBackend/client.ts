// src/lib/phoneVerificationBackend/client.ts
// 入口 "./client": 電話番号の確認の口の画面の側の使い口(選んだ実装・差し替え口)・誤り・型。
// ブラウザの SDK は操作を呼んだ時に初めて読む。node・firebase-admin・サーバーの物は読まない

export { getPhoneVerificationClientAdapter, setPhoneVerificationClientAdapterOverride } from "./clientOverride";
export {
  PhoneVerificationFailedError,
  PhoneVerificationRateLimitedError,
  PhoneVerificationRejectedError,
  PhoneVerificationUnsupportedError,
} from "./errors";
export type { PhoneVerificationFailedReason, PhoneVerificationRejectedReason } from "./errors";
export type {
  PhoneVerificationChallenge,
  PhoneVerificationClientAdapter,
  PhoneVerificationClientOperations,
  PhoneVerificationClientServer,
  PhoneVerificationClientStartInput,
  PhoneVerificationProof,
  PhoneVerificationStartResult,
} from "./adapter";
