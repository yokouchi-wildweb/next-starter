// src/domains/core/auth/constants/loginFailure.ts

/**
 * ログイン失敗理由 (audit_logs の metadata.reason に格納される値の集合)。
 *
 * - wrong_password: パスワード不一致 (既知ユーザー)
 * - own_password_unset: 以前の土台の人(口 auth を自前に移した後、自前のパスワードをまだ決めていない)
 * - user_not_found: 該当メールアドレスのユーザーが存在しない
 * - not_admin_role: 管理者ロール以外のユーザー
 * - status_pending: 仮登録状態
 * - status_withdrawn: 退会済み状態
 * - short_locked: 短期ロック中の試行 (locked_until 未到来)
 * - permanent_locked: 永続ロック中の試行 (status=security_locked)
 *
 * 追加する場合は、SQL 集計クエリ・admin UI ラベル側も同期して更新すること。
 */
export const LOGIN_FAILURE_REASONS = [
  "wrong_password",
  "own_password_unset",
  "user_not_found",
  "not_admin_role",
  "status_pending",
  "status_withdrawn",
  "short_locked",
  "permanent_locked",
] as const;

export type LoginFailureReason = (typeof LOGIN_FAILURE_REASONS)[number];

/**
 * メール + パスワードのログインの失敗を利用者へ伝える理由(D82: 分けて出す)。応答の code(鍵だけ。文は authConfig.login.texts.failures)。
 * - account_not_found: そのメールでパスワードを持つアカウントが無い(未登録・外部ログインだけの人も同じ、D78 D89)
 * - wrong_password: アカウントはあるがパスワードが違う(自前のパスワードをまだ決めていない以前の土台の人も: 再設定で入れる)
 * 読み手: services/server/localLogin.ts(自前のパスワード)・POST /api/auth/password/account-status(選んだ実装のパスワードを
 * クライアントで確かめて断られた後に、どちらかを聞く)・パスワードの再設定(POST /api/auth/password/forgot の account_not_found)
 */
export const LOGIN_FAILURE_CODES = ["account_not_found", "wrong_password"] as const;

export type LoginFailureCode = (typeof LOGIN_FAILURE_CODES)[number];

/**
 * ロック中のログイン(D87)の応答の code。自前のログインは 403 でこれと details { permanent, minutesLeft, lockedUntil } を返す
 * (permanent = 永続のロック security_locked、minutesLeft = 一時のロックの残りの分・切り上げ、永続は null)。文は authConfig.login.texts
 */
export const LOGIN_LOCKED_CODE = "account_locked";

/**
 * 自前のログインの失敗の回数が上限に届いた断り(429)の応答の code。message は authConfig.login.texts.limited に待つ分を入れた文で、
 * 画面はそのまま出す
 */
export const LOGIN_LIMITED_CODE = "login_limited";

export type LoginLockedDetails = {
  permanent: boolean;
  minutesLeft: number | null;
  /** 一時のロックの終わり(ISO)。永続は null */
  lockedUntil: string | null;
};
