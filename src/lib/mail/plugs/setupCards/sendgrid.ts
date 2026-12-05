// src/lib/mail/plugs/setupCards/sendgrid.ts
// 増設点 setupCards(lib setup)の札 sendgrid: SendGrid(メールの送信)。選択表で mail に sendgrid を選んだ時に出る。手順: docs/setup/services/sendgrid.md

import type { SetupCard } from "@/lib/setup/points";

export const card: SetupCard = {
  title: "SendGrid(メールの送信)",
  need: { backend: ["mail.sendgrid"] },
  env: {
    SENDGRID_API_KEY: { how: "console", secret: true },
  },
  console: "https://app.sendgrid.com/settings/api_keys",
  humanOnly: ["login", "identity"],
  guide: "docs/setup/services/sendgrid.md",
};
