// src/lib/phoneVerificationBackend/plugs/phoneVerificationClient/firebase.ts
// 電話番号の確認の口の画面の側(選ぶ点 phoneVerificationClient)の実装 firebase: 字面の宣言 declaration と本体 adapter(ブラウザの SDK)。
// SDK は操作を呼んだ時に初めて読む(起動時の知らせが ./server からこの項目を読むので、読んだだけで SDK を初期化しない)

import type { BackendSideDeclaration } from "@/lib/backends";
import { firebaseClientMissing, type FirebaseClientRequiredKey } from "@/lib/firebase";

import type { PhoneVerificationClientAdapter } from "../../points";
import { createFirebasePhoneVerificationClient } from "../../firebaseClient/operations";

export const declaration = {
  provides: ["phoneVerification.start", "phoneVerification.confirm"],
  requires: [],
  billing: [{ kind: "usage", unit: "sms" }],
  env: {
    required: [
      "NEXT_PUBLIC_FIREBASE_API_KEY",
      "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN",
      "NEXT_PUBLIC_FIREBASE_PROJECT_ID",
      "NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET",
      "NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID",
      "NEXT_PUBLIC_FIREBASE_APP_ID",
    ],
  },
} as const satisfies BackendSideDeclaration;

// 公開の設定の鍵 → その値を埋める env の名前(src/config/lib/firebase.config.ts の字面と同じ)
const ENV_OF: Record<FirebaseClientRequiredKey, string> = {
  apiKey: "NEXT_PUBLIC_FIREBASE_API_KEY",
  authDomain: "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN",
  projectId: "NEXT_PUBLIC_FIREBASE_PROJECT_ID",
  storageBucket: "NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET",
  messagingSenderId: "NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID",
  appId: "NEXT_PUBLIC_FIREBASE_APP_ID",
};

export const adapter: PhoneVerificationClientAdapter = {
  // 公開の設定の有無だけを見る(SDK を読まない・初期化しない)
  isConfigured: () => {
    const missing = firebaseClientMissing();
    return missing.length === 0 ? { configured: true } : { configured: false, missing: missing.map((key) => ENV_OF[key]) };
  },
  bind: createFirebasePhoneVerificationClient(() => import("../../firebaseClient/sdk").then((m) => m.firebasePhoneSdk)),
};
