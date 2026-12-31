// src/lib/phoneVerificationBackend/points.ts
// 型だけの入口: この地区の点の約束の型だけを出す。差す側の項目はここだけを型として読む(値は無い)。点の宣言: ./extensionPoints.ts

export type {
  ConfirmedPhone,
  PhoneVerificationAdapter,
  PhoneVerificationChallenge,
  PhoneVerificationClientAdapter,
  PhoneVerificationClientOperations,
  PhoneVerificationClientServer,
  PhoneVerificationClientStartInput,
  PhoneVerificationConfirmInput,
  PhoneVerificationDiscardInput,
  PhoneVerificationProof,
  PhoneVerificationStartInput,
  PhoneVerificationStartResult,
} from "./adapter";
