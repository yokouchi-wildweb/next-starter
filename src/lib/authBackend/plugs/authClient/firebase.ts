// src/lib/authBackend/plugs/authClient/firebase.ts
// 認証の口の画面の側(選ぶ点 authClient)の実装 firebase: 字面の宣言 declaration と本体 adapter(ブラウザの SDK、@/lib/firebase/client)。
// SDK は操作を呼んだ時に初めて読む(起動時の知らせが ./server からこの項目を読むので、読んだだけで SDK を初期化しない)

import type { BackendDeclaration } from "@/lib/backends";
import { firebaseClientMissing, type FirebaseClientRequiredKey } from "@/lib/firebase";

import type { AuthClientAdapter } from "../../points";
import { createFirebaseAuthClientOperations } from "../../firebaseClient/operations";
import { createSharedLoad } from "../../firebaseClient/sharedLoad";

export const declaration = {
  provides: [
    "auth.signInWithPassword",
    "auth.signInWithToken",
    "auth.signOut",
    "auth.observeSession",
    "auth.getIdToken",
    "auth.linkPhoneNumber",
  ],
  requires: [],
  billing: [{ kind: "mau" }],
  env: {
    required: [
      "NEXT_PUBLIC_FIREBASE_API_KEY",
      "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN",
      "NEXT_PUBLIC_FIREBASE_PROJECT_ID",
      "NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET",
      "NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID",
      "NEXT_PUBLIC_FIREBASE_APP_ID",
    ],
    optional: ["NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID"],
  },
} as const satisfies BackendDeclaration;

// 公開の設定の鍵 → その値を埋める env の名前(src/config/lib/firebase.config.ts の字面と同じ)
const ENV_OF: Record<FirebaseClientRequiredKey, string> = {
  apiKey: "NEXT_PUBLIC_FIREBASE_API_KEY",
  authDomain: "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN",
  projectId: "NEXT_PUBLIC_FIREBASE_PROJECT_ID",
  storageBucket: "NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET",
  messagingSenderId: "NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID",
  appId: "NEXT_PUBLIC_FIREBASE_APP_ID",
};

const loadSdk = createSharedLoad(() => import("../../firebaseClient/sdk").then((m) => m.firebaseClientSdk));

const operations = createFirebaseAuthClientOperations(loadSdk);

export const adapter: AuthClientAdapter = {
  // 公開の設定の有無だけを見る(SDK を読まない・初期化しない)
  isConfigured: () => {
    const missing = firebaseClientMissing();
    return missing.length === 0 ? { configured: true } : { configured: false, missing: missing.map((key) => ENV_OF[key]) };
  },
  // 提供元のトークンでログインするのでアプリのセッションの操作は使わない
  bind: () => operations,
};
