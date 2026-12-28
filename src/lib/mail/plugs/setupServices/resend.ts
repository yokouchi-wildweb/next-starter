// src/lib/mail/plugs/setupServices/resend.ts
// 増設点 setupServices(lib setup)のセットアップ定義 resend: Resend(メールの送信)。選択表で mail に resend を選んだ時に出る。確かめ: 接続確認のメールを 1 通送る(送信元 onboarding@resend.dev の間は Resend のアカウントのアドレスにだけ届く)。手順: docs/setup/services/resend.md

import type { SetupService } from "@/lib/setup/points";

export const service: SetupService = {
  title: "Resend(メールの送信)",
  label: "Resend",
  category: "mail",
  need: { backend: ["mail.resend"] },
  env: {
    RESEND_API_KEY: { how: "console", secret: true },
  },
  check: "pnpm ops mail test-send -- --to=<Resend のアカウントのアドレス> --message=simple",
  console: "https://resend.com/api-keys",
  humanOnly: ["login"],
  guide: "docs/setup/services/resend.md",
};
