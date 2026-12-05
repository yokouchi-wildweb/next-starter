// src/lib/mail/plugs/setupCards/resend.ts
// 増設点 setupCards(lib setup)の札 resend: Resend(メールの送信)。選択表で mail に resend を選んだ時に出る。手順: docs/setup/services/resend.md

import type { SetupCard } from "@/lib/setup/points";

export const card: SetupCard = {
  title: "Resend(メールの送信)",
  need: { backend: ["mail.resend"] },
  env: {
    RESEND_API_KEY: { how: "console", secret: true },
  },
  console: "https://resend.com/api-keys",
  humanOnly: ["login"],
  guide: "docs/setup/services/resend.md",
};
