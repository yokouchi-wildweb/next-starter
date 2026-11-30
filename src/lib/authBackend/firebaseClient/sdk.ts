// src/lib/authBackend/firebaseClient/sdk.ts
// 実装 firebase(画面の側)の SDK の口の本物: firebase/auth の関数を @/lib/firebase/client の auth に束ねる。
// ブラウザの SDK を読むのはこのファイルだけ。読み手は項目 plugs/authClient/firebase.ts の遅い import だけ(起動時に読まない)
// "use client" は付けない: 部品でなく、印を付けるとサーバーの束から読んだ時に client の参照になる(core/lib.md entry_no_use_client と同じ理由)

import {
  applyActionCode,
  checkActionCode,
  confirmPasswordReset,
  linkWithCredential,
  linkWithPhoneNumber,
  onAuthStateChanged,
  PhoneAuthProvider,
  RecaptchaVerifier,
  signInWithCustomToken,
  signInWithEmailAndPassword,
  signInWithEmailLink,
  signOut,
  unlink,
  updatePassword,
  type User,
  verifyPasswordResetCode,
} from "firebase/auth";

import { auth } from "@/lib/firebase/client";

import type { FirebaseClientSdk, FirebaseClientUser, FirebaseClientVerifier } from "./operations";

// 操作から戻るユーザー・確認の部品は、ここで SDK から得た本物だけ
const asUser = (user: FirebaseClientUser) => user as User;
const asVerifier = (verifier: FirebaseClientVerifier) => verifier as RecaptchaVerifier;

export const firebaseClientSdk: FirebaseClientSdk = {
  currentUser: () => auth.currentUser,
  signInWithEmailAndPassword: (email, password) => signInWithEmailAndPassword(auth, email, password),
  signInWithCustomToken: (token) => signInWithCustomToken(auth, token),
  signOut: () => signOut(auth),
  onAuthStateChanged: (listener) => onAuthStateChanged(auth, listener),
  verifyPasswordResetCode: (code) => verifyPasswordResetCode(auth, code),
  confirmPasswordReset: (code, newPassword) => confirmPasswordReset(auth, code, newPassword),
  checkActionCode: (code) => checkActionCode(auth, code),
  applyActionCode: (code) => applyActionCode(auth, code),
  signInWithEmailLink: (email, url) => signInWithEmailLink(auth, email, url),
  updatePassword: (user, newPassword) => updatePassword(asUser(user), newPassword),
  createVerifier: (container, onExpired) =>
    new RecaptchaVerifier(auth, container, { size: "invisible", ...(onExpired ? { "expired-callback": onExpired } : {}) }),
  linkWithPhoneNumber: (user, phoneNumber, verifier) => linkWithPhoneNumber(asUser(user), phoneNumber, asVerifier(verifier)),
  verifyPhoneNumber: (phoneNumber, verifier) => new PhoneAuthProvider(auth).verifyPhoneNumber(phoneNumber, asVerifier(verifier)),
  async replacePhoneNumber(user, verificationId, code) {
    const credential = PhoneAuthProvider.credential(verificationId, code);
    try {
      await unlink(asUser(user), PhoneAuthProvider.PROVIDER_ID);
    } catch {
      // 電話番号が結ばれていなければ外す物が無い(飛ばす)
    }
    return linkWithCredential(asUser(user), credential);
  },
};
