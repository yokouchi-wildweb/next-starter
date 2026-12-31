// src/lib/phoneVerificationBackend/index.ts
// 入口 ".": 送るだけの業者から実装を作る道具・送る文・送る関数が投げる誤り(実装を足す側が読む。画面の側もサーバーの側も)。
// 選んだ実装は読まない(読むと、実装の項目 → この入口 → 選んだ実装 の輪になる)。口を使う側の入口は ./server.ts・./client.ts

export { createCodeSenderAdapter, createCodeSenderClientAdapter } from "./codeSender";
export type { CodeSenderOptions } from "./codeSender";
export { PHONE_CODE_LENGTH, PHONE_CODE_MAX_TRIES, PHONE_CODE_TTL_SECONDS } from "./codeCore";
export type { DeliverPhoneCode, PhoneCodeMessage } from "./codeCore";
export { phoneCodeText } from "./codeText";
export type { PhoneVerificationBackendConfig, PhoneVerificationBackendOverride } from "./config";
export { PhoneVerificationFailedError, PhoneVerificationRateLimitedError } from "./errors";
