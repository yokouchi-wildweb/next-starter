// src/lib/mail/plugs/setupServices/smtp.ts
// 増設点 setupServices(lib setup)のセットアップ定義 smtp: 外の SMTP サーバー(業者・レンタルサーバー)からのメールの送信。
// 選択表で mail に smtp を選んだ時に出る。手順: docs/setup/services/smtp.md

import type { SetupService } from "@/lib/setup/points";

export const service: SetupService = {
  title: "SMTP(メールの送信)",
  label: "SMTP",
  category: "mail",
  need: { backend: ["mail.smtp"] },
  env: {
    SMTP_HOST: { how: "console", secret: false },
    SMTP_PORT: {
      how: "console",
      secret: false,
      optionalIn: ["development", "production"],
      fallback: "無ければ 587(つないでから暗号化)で送る。465(最初から暗号化)だけの業者では入れる",
    },
    SMTP_USER: { how: "console", secret: false },
    SMTP_PASSWORD: { how: "console", secret: true },
  },
  humanOnly: ["login"],
  guide: "docs/setup/services/smtp.md",
};
