// src/lib/mail/plugs/mail/smtp.ts
// メールの口(選ぶ点 mail)の実装 smtp: 字面の宣言 declaration と本体 adapter(送信の処理は ../../smtp/createSmtpAdapter.ts)

import type { BackendDeclaration } from "@/lib/backends";

import type { MailAdapter } from "../../points";
import { createSmtpAdapter } from "../../smtp/createSmtpAdapter";

export const declaration = {
  provides: ["mail.send"],
  requires: [],
  // 契約する業者しだい(定額か通数)
  billing: [{ kind: "fixed" }, { kind: "usage", unit: "message" }],
  env: { required: ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD"], optional: ["SMTP_PORT"] },
  about:
    "SMTP に対応する業者やサーバーなら、どこからでも送れる。届かなかった・開かれた等の知らせは受け取れない。1 通ごとにつなぎ直すので、大量の一斉送信は Resend や SendGrid より遅い。自前のサーバーからは届きにくくなる事がある。迷ったら Resend か SendGrid",
} as const satisfies BackendDeclaration;

export const adapter: MailAdapter = createSmtpAdapter({ env: () => process.env });
