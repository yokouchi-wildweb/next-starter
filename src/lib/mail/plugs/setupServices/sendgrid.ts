// src/lib/mail/plugs/setupServices/sendgrid.ts
// 増設点 setupServices(lib setup)のセットアップ定義 sendgrid: SendGrid(メールの送信)。選択表で mail に sendgrid を選んだ時に出る。手順: docs/setup/services/sendgrid.md

import type { SetupService } from "@/lib/setup/points";

export const service: SetupService = {
  title: "SendGrid(メールの送信)",
  label: "SendGrid",
  category: "mail",
  need: { backend: ["mail.sendgrid"] },
  env: {
    SENDGRID_API_KEY: { how: "console", secret: true },
  },
  console: "https://app.sendgrid.com/settings/api_keys",
  humanOnly: ["login", "identity"],
  guide: "docs/setup/services/sendgrid.md",
};
