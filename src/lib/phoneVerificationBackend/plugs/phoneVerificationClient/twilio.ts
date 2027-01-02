// src/lib/phoneVerificationBackend/plugs/phoneVerificationClient/twilio.ts
// 電話番号の確認の口の画面の側(選ぶ点 phoneVerificationClient)の実装 twilio: 送るのも照らすのもサーバーなので、鍵も提供元の部品も無い

import type { BackendSideDeclaration } from "@/lib/backends";

import { createCodeSenderClientAdapter } from "../../codeSender";
import type { PhoneVerificationClientAdapter } from "../../points";

export const declaration = {
  provides: ["phoneVerification.start", "phoneVerification.confirm"],
  requires: [],
  billing: [{ kind: "usage", unit: "sms" }],
  env: { required: [] },
} as const satisfies BackendSideDeclaration;

export const adapter: PhoneVerificationClientAdapter = createCodeSenderClientAdapter({ implementation: "twilio" });
