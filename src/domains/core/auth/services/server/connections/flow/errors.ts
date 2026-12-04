// src/domains/core/auth/services/server/connections/flow/errors.ts
// 提供元の流れの失敗の戻り先のコード(中身はサーバーの記録だけ)。
// - ログイン(mode login): /login?login_error=<code>(画面 LoginError が文に替える。LOGIN_ERROR_CODES の外の値は loader が落とす)。
//   始めた画面の行き先は returnTo で保つ(D91 (c))、案内の値(already_registered の means・provider)はクエリ
// - 用途を足す(mode add): 開始の redirect_after に ?connection_error=<code>(画面は 26 / 02-7 の接続の画面)

/** ログインの失敗のコード */
export const LOGIN_ERROR_CODES = [
  "invalid_state",
  "provider_error",
  "rejected",
  "forbidden",
  /** 登録の入口(intent signup)で退会者に当たり、値 withdrawn が refuse(D63) */
  "withdrawn",
  /** ログインの入口(intent login)の身元が退会者のもの(D124: 券もセッションも出さない) */
  "account_unavailable",
  /** 管理者が削除した(論理削除の)利用者の身元・メール(D122) */
  "email_unavailable",
  /** 身元は在るが用途 login の許可が無い(通知だけ・API だけでつないだ外部アカウント、D54 (5)) */
  "no_login_grant",
  /** 新しい身元で提供元がメールを返さなかった(新規登録に進めない、D75) */
  "email_required",
  /** 新しい身元のメールが本登録済みの利用者のもの(案内 = 当たった人の手段、クエリ means・provider、D86 D91 (c)) */
  "already_registered",
  /** 切り替えを待つ間(D103: 認証の切り替えの命令の成功の記録が無い、メンテと同じ扱い) */
  "auth_switch_pending",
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
  /** 切り替えを待つ間(D103) */
  "auth_switch_pending",
  "failed",
] as const;
export type ConnectionErrorCode = (typeof CONNECTION_ERROR_CODES)[number];

/** 失敗のときの戻り先(サイト内のパス) */
export const LOGIN_ERROR_PATH = "/login";
/** 休会中の利用者の戻り先 */
export const REACTIVATE_PATH = "/reactivate";

/** 流れの中の誤り(戻り先のコードと、戻り先に足すクエリを持つ) */
export class ConnectionFlowError extends Error {
  constructor(
    readonly code: LoginErrorCode | ConnectionErrorCode,
    message: string,
    /** 戻り先に足すクエリ(already_registered の means・provider など。中身は画面の案内だけ) */
    readonly params: Readonly<Record<string, string>> = {},
  ) {
    super(message);
    this.name = "ConnectionFlowError";
  }
}

/** ログインの失敗の戻り先。redirectAfter = 始めた画面の行き先(保つ、D91 (c)) */
export function loginErrorPath(code: LoginErrorCode, params: Readonly<Record<string, string>> = {}, redirectAfter?: string): string {
  const query = new URLSearchParams({ login_error: code, ...params });
  if (redirectAfter && redirectAfter !== "/") query.set("returnTo", redirectAfter);
  return `${LOGIN_ERROR_PATH}?${query.toString()}`;
}

/** サイト内のパスに connection_error を足す */
export function connectionErrorPath(redirectAfter: string, code: ConnectionErrorCode): string {
  const url = new URL(redirectAfter, "http://site.invalid");
  url.searchParams.set("connection_error", code);
  return `${url.pathname}${url.search}${url.hash}`;
}
