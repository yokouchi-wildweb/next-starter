// src/lib/authBackend/identity.ts
// 身元の言葉: 確かめた資格が示す身元の型と、手段・発行者の字面。提供元の項目(connectionProviders)とドメイン認証が同じ言葉で話す

/**
 * 認証の手段の短い名前(セッションのクレーム amr の語彙。RFC 8176 の考えに倣う)
 * pwd = パスワード / link = メールのリンク / sms = 電話の確認コード / oauth = 外部の提供元のログイン / token = 発行済みのトークン(カスタムトークン等)
 */
export const AUTH_METHODS = ["pwd", "link", "sms", "oauth", "token"] as const;
export type AuthMethod = (typeof AUTH_METHODS)[number];

/** 自前の資格の発行者の文字列(セッションのクレーム idn.iss。予約) */
export const LOCAL_AUTH_ISSUER = "local";

/**
 * 確かめた資格が示す身元。authTime = その提供元でログインした時刻(秒)、分からなければ null。
 * issuer = 身元の発行者(提供元のトークンの iss をそのまま、自前 = "local")、
 * (issuer, accountId) が身元の一意の鍵。method = その資格を得た手段(分からなければ null)
 */
export type VerifiedCredential = {
  accountId: string;
  email: string | null;
  authTime: number | null;
  issuer: string;
  method: AuthMethod | null;
};
