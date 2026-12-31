// src/config/lib/sms.config.ts
// SMS の送信の設定の上書き(@lib-config/sms)。キーと既定: src/lib/sms/config.ts。手順: docs/setup/services/twilio.md
// 鍵は関数のまま(呼んだ時に読む。lib の ./server だけが呼ぶ)
import type { SmsOverride } from "@/lib/sms/server";

export default {
  twilio: {
    accountSid: () => process.env.TWILIO_ACCOUNT_SID,
    apiKeySid: () => process.env.TWILIO_API_KEY_SID,
    apiKeySecret: () => process.env.TWILIO_API_KEY_SECRET,
    sender: () => process.env.TWILIO_SENDER,
  },
} satisfies SmsOverride;
