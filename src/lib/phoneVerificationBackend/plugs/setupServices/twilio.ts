// src/lib/phoneVerificationBackend/plugs/setupServices/twilio.ts
// 増設点 setupServices(lib setup)のセットアップ定義 twilio: Twilio(SMS の送信)。選択表で phoneVerification に twilio を選んだ時か、お知らせの SMS(messaging の送信チャンネル sms)を Twilio で開けた時に出る。手順: docs/setup/services/twilio.md
// 送る lib sms でなくここに置く: 出る条件が口 phoneVerification と messaging の送信チャンネルの名前を持ち、lib sms はどちらも知らない

import type { SetupService } from "@/lib/setup/points";

export const service: SetupService = {
  title: "Twilio(SMS の送信)",
  label: "Twilio",
  category: "sms",
  need: { backend: ["phoneVerification.twilio"], messagingChannel: ["sms.twilio"] },
  env: {
    TWILIO_ACCOUNT_SID: { how: "console", secret: false },
    TWILIO_API_KEY_SID: { how: "console", secret: false },
    TWILIO_API_KEY_SECRET: { how: "console", secret: true },
    TWILIO_SENDER: { how: "console", secret: false },
  },
  console: "https://console.twilio.com",
  humanOnly: ["login", "identity", "payment"],
  guide: "docs/setup/services/twilio.md",
};
