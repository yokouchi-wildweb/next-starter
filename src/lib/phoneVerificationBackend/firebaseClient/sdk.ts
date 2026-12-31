// src/lib/phoneVerificationBackend/firebaseClient/sdk.ts
// 実装 firebase(画面の側)の SDK の口の本物。ブラウザの SDK を読むのはこのファイルだけ。読み手は項目 plugs/phoneVerificationClient/firebase.ts の遅い import だけ
// 既定のアプリからは公開の設定(options)だけを借りる。既定の auth は読まず書かない

import { deleteApp, initializeApp } from "firebase/app";
import {
  inMemoryPersistence,
  initializeAuth,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signOut,
} from "firebase/auth";

import { app as defaultApp, firebaseClientNotConfigured, isFirebaseClientConfigured } from "@/lib/firebase/client";

import type { FirebasePhoneSdk, FirebasePhoneVerifier } from "./operations";

let sequence = 0;

/** createVerifier が返す本物。操作から戻る部品はこれだけ */
type SdkVerifier = FirebasePhoneVerifier & { recaptcha: RecaptchaVerifier };

export const firebasePhoneSdk: FirebasePhoneSdk = {
  open() {
    if (!isFirebaseClientConfigured()) throw firebaseClientNotConfigured();
    // 名前は確認ごとに変える(前の片づけが終わる前に送り直しても、開発中の読み直しの後でもぶつからない)
    const app = initializeApp(defaultApp.options, `phoneVerification-${Date.now()}-${++sequence}`);
    // 記憶の中だけに持つ: 保存しないので、ほかのタブや次の訪問にこのログインが残らない
    const auth = initializeAuth(app, { persistence: inMemoryPersistence });
    return {
      createVerifier(container, onExpired): SdkVerifier {
        const parent = typeof container === "string" ? document.getElementById(container) : container;
        // 見えない確認は置いた要素を片づけず、同じ要素に 2 度置くと失敗する。確認ごとに空の要素を作り、片づける時に外す
        const holder = document.createElement("div");
        parent?.appendChild(holder);
        const recaptcha = new RecaptchaVerifier(auth, parent ? holder : container, {
          size: "invisible",
          ...(onExpired ? { "expired-callback": onExpired } : {}),
        });
        return {
          recaptcha,
          clear() {
            recaptcha.clear();
            holder.remove();
          },
        };
      },
      signInWithPhoneNumber: async (phoneNumber, verifier) => {
        const confirmation = await signInWithPhoneNumber(auth, phoneNumber, (verifier as SdkVerifier).recaptcha);
        return { confirm: async (code) => (await confirmation.confirm(code)).user };
      },
      signOut: () => signOut(auth),
      dispose: () => deleteApp(app),
    };
  },
};
