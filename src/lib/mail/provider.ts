// src/lib/mail/provider.ts

/**
 * 上流が持つメールの実装の名前
 * - resend: Resend（デフォルト）
 * - sendgrid: SendGrid
 * - smtp: 外の SMTP サーバー(業者・レンタルサーバー)
 * - fake: テストの偽物(./fake.ts。選択表には書けない)
 */
export type BuiltinMailProvider = "resend" | "sendgrid" | "smtp" | "fake";

/** メールの実装の名前。上流の名前か、フォークが足した実装(<lib>/plugs/mail/<名前>.ts)の名前 */
export type MailProvider = BuiltinMailProvider | (string & {});
