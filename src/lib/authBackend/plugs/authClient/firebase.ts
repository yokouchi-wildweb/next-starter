// src/lib/authBackend/plugs/authClient/firebase.ts
// 認証の口の画面の側(選ぶ点 authClient)の実装 firebase: 字面の宣言 declaration と本体 adapter(ブラウザの SDK、@/lib/firebase/client)。
// SDK は操作を呼んだ時に初めて読む(起動時の知らせが ./server からこの項目を読むので、読んだだけで SDK を初期化しない)

import type { BackendDeclaration } from "@/lib/backends";
import { isFirebaseClientConfigured } from "@/lib/firebase";

import type { AuthClientAdapter } from "../../points";
import { createFirebaseAuthClientOperations, type FirebaseClientSdk } from "../../firebaseClient/operations";

export const declaration = {
  provides: [
    "auth.signInWithPassword",
    "auth.signInWithToken",
    "auth.signOut",
    "auth.observeSession",
    "auth.getIdToken",
    "auth.verifyPasswordResetCode",
    "auth.confirmPasswordReset",
    "auth.checkActionCode",
    "auth.applyActionCode",
    "auth.signInWithEmailLink",
    "auth.changePassword",
    "auth.linkPhoneNumber",
  ],
  requires: [],
  billing: [{ kind: "mau" }],
  env: { required: ["NEXT_PUBLIC_FIREBASE_API_KEY", "NEXT_PUBLIC_FIREBASE_PROJECT_ID"] },
} as const satisfies BackendDeclaration;

let sdk: Promise<FirebaseClientSdk> | null = null;
const loadSdk = () => (sdk ??= import("../../firebaseClient/sdk").then((m) => m.firebaseClientSdk));

const operations = createFirebaseAuthClientOperations(loadSdk);

export const adapter: AuthClientAdapter = {
  // 公開の設定の有無だけを見る(SDK を読まない・初期化しない)
  isConfigured: () =>
    isFirebaseClientConfigured()
      ? { configured: true }
      : { configured: false, missing: ["NEXT_PUBLIC_FIREBASE_API_KEY", "NEXT_PUBLIC_FIREBASE_PROJECT_ID"] },
  // 提供元のトークンでログインするのでアプリのセッションの操作は使わない
  bind: () => operations,
};
