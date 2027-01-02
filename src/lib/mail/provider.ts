// src/lib/mail/provider.ts

/**
 * メールプロバイダーの種類
 * - resend: Resend（デフォルト）
 * - sendgrid: SendGrid
 * - smtp: 外の SMTP サーバー(業者・レンタルサーバー)
 */
export type MailProvider = "resend" | "sendgrid" | "smtp";
