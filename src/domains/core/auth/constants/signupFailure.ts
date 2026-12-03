// src/domains/core/auth/constants/signupFailure.ts

/**
 * 登録まわりの失敗の記録(audit_logs)の流れと理由(metadata.flow / metadata.reason の値の集合)。loginFailure.ts と同じ置き方。
 *
 * 流れ(flow):
 * - email_link: 確かめのリンクの送信(POST /api/auth/links/signup。入口 /entry の事前登録も同じ道)
 * - early_registration_link: 先行登録リンクの送信(02-6 で道は退役。前の記録の値として残す)
 * - register: 本登録フォームの送信(POST /api/auth/signup/submit)
 * - password_reset: パスワード再設定(POST /api/auth/password/forgot・/password/reset。action は auth.password_reset.failed)
 *
 * 理由(reason):
 * - invalid_email: メールアドレスが無い・文字列でない
 * - disposable_email: 使い捨てメール(黙った止め。利用者には成功を返す)
 * - hide_my_email_blocked: Hide My Email の止め(黙った止め。利用者には成功を返す)
 * - hide_my_email_challenge: Hide My Email で reCAPTCHA v2 の追加の認証を求めた(428)
 * - invalid_input: 本登録の入力が検査に通らない
 * - role_disabled: 求めたロールが使えない
 * - token_invalid / provider_uid_missing / credential_mismatch / email_mismatch: 02-6 までの ID トークンの本登録の理由(前の記録の値として残す)
 * - not_pre_registered: 登録の券が無い・期限切れ・使用済み(02-6 から。前は仮登録が無い)
 * - session_invalidated: 全セッション失効の境目より前の認証
 * - already_registered: すでに本登録済み(409)
 * - password_missing / password_set_failed: パスワードが無い / 提供元のアカウント・パスワードの用意に失敗
 * - user_not_found: パスワード再設定でパスワードを持つ利用者が無い(404 account_not_found、D79)
 * - link_generation_failed / mail_send_failed: 02-6 までの Firebase の再設定のリンクの生成 / メールの送信の失敗(前の記録の値として残す)
 * - rate_limited_ip / rate_limited_subnet: ルートの回数制限(IP / /24)で断った(429。区切りごとに最初の 1 回だけ記録)
 * - recaptcha_failed / recaptcha_challenge: reCAPTCHA で断った(403)/ v2 の追加の認証を求めた(428)。版・誤り・点数は metadata
 *
 * 足す時は、集計の SQL・管理画面の表示も同じ commit で揃える。
 */
export const SIGNUP_FAILURE_FLOWS = ["email_link", "early_registration_link", "register", "password_reset"] as const;

export type SignupFailureFlow = (typeof SIGNUP_FAILURE_FLOWS)[number];

export const SIGNUP_FAILURE_REASONS = [
  "invalid_email",
  "disposable_email",
  "hide_my_email_blocked",
  "hide_my_email_challenge",
  "invalid_input",
  "role_disabled",
  "token_invalid",
  "provider_uid_missing",
  "credential_mismatch",
  "email_mismatch",
  "not_pre_registered",
  "session_invalidated",
  "already_registered",
  "password_missing",
  "password_set_failed",
  "user_not_found",
  "link_generation_failed",
  "mail_send_failed",
  "rate_limited_ip",
  "rate_limited_subnet",
  "recaptcha_failed",
  "recaptcha_challenge",
] as const;

export type SignupFailureReason = (typeof SIGNUP_FAILURE_REASONS)[number];
