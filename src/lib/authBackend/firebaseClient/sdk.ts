// src/lib/authBackend/firebaseClient/sdk.ts
// 実装 firebase(画面の側)の SDK の口の本物: firebase/auth の関数を @/lib/firebase/client の auth に束ねる。
// ブラウザの SDK を読むのはこのファイルだけ。読み手は項目 plugs/authClient/firebase.ts の遅い import だけ(起動時に読まない)
// "use client" は付けない: 部品でなく、印を付けるとサーバーの束から読んだ時に client の参照になる(core/lib.md entry_no_use_client と同じ理由)

import {
  onAuthStateChanged,
  signInWithCustomToken,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";

import { auth } from "@/lib/firebase/client";

import type { FirebaseClientSdk } from "./operations";

export const firebaseClientSdk: FirebaseClientSdk = {
  currentUser: () => auth.currentUser,
  signInWithEmailAndPassword: (email, password) => signInWithEmailAndPassword(auth, email, password),
  signInWithCustomToken: (token) => signInWithCustomToken(auth, token),
  signOut: () => signOut(auth),
  onAuthStateChanged: (listener) => onAuthStateChanged(auth, listener),
};
