// src/lib/authBackend/errors.ts
// 口の操作が投げる事実の誤り。利用者への文言・状態コードは呼び手のドメインが決める(lib は事実だけ返す)

/** メール・電話番号が別のアカウントで使われている */
export class AuthAccountExistsError extends Error {
  readonly field: "email" | "phoneNumber";

  constructor(field: "email" | "phoneNumber", options?: { cause?: unknown }) {
    super(`auth account already exists for ${field}`, options);
    this.name = "AuthAccountExistsError";
    this.field = field;
  }
}

/** 変える対象のアカウントが提供元に無い */
export class AuthAccountNotFoundError extends Error {
  constructor(options?: { cause?: unknown }) {
    super("auth account not found", options);
    this.name = "AuthAccountNotFoundError";
  }
}

/** 資格が通らない(誤り・期限切れ・失効・無効化されたアカウント) */
export class AuthCredentialRejectedError extends Error {
  constructor(options?: { cause?: unknown }) {
    super("auth credential rejected", options);
    this.name = "AuthCredentialRejectedError";
  }
}

/** 選んだ実装が扱わない操作・資格の種類(宣言の provides に無い語) */
export class AuthOperationUnsupportedError extends Error {
  readonly implementation: string;
  readonly operation: string;

  constructor(implementation: string, operation: string) {
    super(`auth implementation "${implementation}" does not support ${operation}`);
    this.name = "AuthOperationUnsupportedError";
    this.implementation = implementation;
    this.operation = operation;
  }
}
