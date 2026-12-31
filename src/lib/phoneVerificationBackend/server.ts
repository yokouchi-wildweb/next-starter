// src/lib/phoneVerificationBackend/server.ts
// 入口 "./server": 電話番号の確認の口のサーバーの側の使い口(選んだ実装・差し替え口)・口の状態(サーバーと画面の両側)・誤り・型

export { getPhoneVerificationAdapter, setPhoneVerificationAdapterOverride } from "./override";
export { phoneVerificationBackendStatus, phoneVerificationClientBackendStatus } from "./backendStatus";
export {
  PhoneVerificationFailedError,
  PhoneVerificationRateLimitedError,
  PhoneVerificationRejectedError,
  PhoneVerificationUnsupportedError,
} from "./errors";
export type { PhoneVerificationFailedReason, PhoneVerificationRejectedReason } from "./errors";
export type {
  ConfirmedPhone,
  PhoneCodeRecord,
  PhoneCodeStore,
  PhoneVerificationAdapter,
  PhoneVerificationConfirmInput,
  PhoneVerificationDiscardInput,
  PhoneVerificationOperations,
  PhoneVerificationProof,
  PhoneVerificationStartInput,
  PhoneVerificationStartResult,
} from "./adapter";
