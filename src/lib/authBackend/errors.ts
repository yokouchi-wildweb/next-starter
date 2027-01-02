// src/lib/authBackend/errors.ts
// 提供元の項目が投げる事実の誤り。利用者への文言・状態コードは呼び手のドメインが決める(lib は事実だけ返す)

/** 資格が通らない(誤り・期限切れ・失効・無効化されたアカウント) */
export class AuthCredentialRejectedError extends Error {
  constructor(options?: { cause?: unknown }) {
    super("auth credential rejected", options);
    this.name = "AuthCredentialRejectedError";
  }
}
