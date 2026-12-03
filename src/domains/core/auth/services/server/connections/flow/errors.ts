// src/domains/core/auth/services/server/connections/flow/errors.ts
// 提供元の流れの失敗の戻り先のコード(中身はサーバーの記録だけ)。
// - ログイン(mode login): /login?login_error=<code>(画面 LoginError が文に替える。LOGIN_ERROR_CODES の外の値は loader が落とす)
// - 用途を足す(mode add): 開始の redirect_after に ?connection_error=<code>(画面は 26 / 02-7 の接続の画面)

/** ログインの失敗のコード */
export const LOGIN_ERROR_CODES = [
  "invalid_state",
  "provider_error",
  "rejected",
  "forbidden",
  "withdrawn",
  "linked_account",
  /** 身元は在るが用途 login の許可が無い(通知だけ・API だけでつないだ外部アカウント、D54 (5)) */
  "no_login_grant",
  /** 身元が無く、この提供元では新しく作らない(Google・X の新規は 02-6 の登録の流れ) */
  "not_registered",
  "failed",
] as const;
export type LoginErrorCode = (typeof LOGIN_ERROR_CODES)[number];

/** 用途を足す時の失敗のコード */
export const CONNECTION_ERROR_CODES = [
  "invalid_state",
  "provider_error",
  "rejected",
  "forbidden",
  /** 別の利用者につながっている外部アカウント */
  "held_by_other",
  /** 1 人の上限(perPersonLimit)に達している */
  "limit_reached",
  /** この提供元 × 用途は使えない(設定で出していない・項目が無い) */
  "not_available",
  "failed",
] as const;
export type ConnectionErrorCode = (typeof CONNECTION_ERROR_CODES)[number];

/** 失敗のときの戻り先(サイト内のパス) */
export const LOGIN_ERROR_PATH = "/login";
/** 休会中の利用者の戻り先 */
export const REACTIVATE_PATH = "/reactivate";

/** 流れの中の誤り(戻り先のコードを持つ) */
export class ConnectionFlowError extends Error {
  constructor(
    readonly code: LoginErrorCode | ConnectionErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ConnectionFlowError";
  }
}

export function loginErrorPath(code: LoginErrorCode): string {
  return `${LOGIN_ERROR_PATH}?login_error=${code}`;
}

/** サイト内のパスに connection_error を足す */
export function connectionErrorPath(redirectAfter: string, code: ConnectionErrorCode): string {
  const url = new URL(redirectAfter, "http://site.invalid");
  url.searchParams.set("connection_error", code);
  return `${url.pathname}${url.search}${url.hash}`;
}
