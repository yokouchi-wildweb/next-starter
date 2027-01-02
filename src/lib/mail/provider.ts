// src/lib/mail/provider.ts

/**
 * メールプロバイダーの種類
 * - resend: Resend（デフォルト）
 * - sendgrid: SendGrid
 * - smtp: 外の SMTP サーバー(業者・レンタルサーバー)
 * - fake: テストの偽物(./fake.ts。選択表には書けない)
 */
export type MailProvider = "resend" | "sendgrid" | "smtp" | "fake";
