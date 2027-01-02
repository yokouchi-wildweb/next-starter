// src/lib/phoneVerificationBackend/plugs/phoneVerification/firebase.ts
// 電話番号の確認の口(選ぶ点 phoneVerification)の実装 firebase: 字面の宣言 declaration と本体 adapter(Admin SDK の Auth、@/lib/firebase/server)

import type { BackendDeclaration } from "@/lib/backends";
import { getServerAuth, isFirebaseServerConfigured } from "@/lib/firebase/server";

import type { PhoneVerificationAdapter } from "../../points";
import { createFirebasePhoneVerificationOperations } from "../../firebase/operations";

export const declaration = {
  provides: ["phoneVerification.start", "phoneVerification.confirm"],
  requires: [],
  billing: [{ kind: "usage", unit: "sms" }],
  env: { required: ["MY_SERVICE_ACCOUNT_KEY"] },
  about: "確認コードの送信と照合を任せられる。Firebase の有料プランが要る。お知らせの SMS は送れないので、使うなら Twilio も別に契約する",
} as const satisfies BackendDeclaration;

const operations = createFirebasePhoneVerificationOperations(getServerAuth);

export const adapter: PhoneVerificationAdapter = {
  // 鍵の有無だけを見る(SDK を初期化しない)
  isConfigured: () =>
    isFirebaseServerConfigured() ? { configured: true } : { configured: false, missing: ["MY_SERVICE_ACCOUNT_KEY"] },
  // コードは Firebase が照合するので、コードの置き場は使わない
  bind: () => operations,
};
