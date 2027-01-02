// src/lib/phoneVerificationBackend/plugs/phoneVerification/twilio.ts
// 電話番号の確認の口(選ぶ点 phoneVerification)の実装 twilio: コードはこの lib が作って照合し、Twilio(@/lib/sms)は送るだけ

import type { BackendDeclaration } from "@/lib/backends";
import { createTwilioSmsSender } from "@/lib/sms/server";

import { createCodeSenderAdapter } from "../../codeSender";
import type { PhoneVerificationAdapter } from "../../points";
import { createSmsDelivery } from "../../smsDelivery";

export const declaration = {
  provides: ["phoneVerification.start", "phoneVerification.confirm"],
  requires: [],
  billing: [{ kind: "usage", unit: "sms" }],
  env: { required: ["TWILIO_ACCOUNT_SID", "TWILIO_API_KEY_SID", "TWILIO_API_KEY_SECRET", "TWILIO_SENDER"] },
  about: "コードの作成と照合はアプリ、送信は Twilio。お知らせの SMS も同じ契約で送れる。1 通の料金は Firebase より高い",
} as const satisfies BackendDeclaration;

const sender = createTwilioSmsSender();

export const adapter: PhoneVerificationAdapter = createCodeSenderAdapter({
  implementation: "twilio",
  isConfigured: () => sender.isConfigured(),
  deliver: createSmsDelivery({ implementation: "twilio", sender }),
});
