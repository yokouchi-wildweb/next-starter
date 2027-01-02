// src/lib/firebase/client/notConfigured.ts
// ブラウザで Firebase が未設定のまま使われた時の誤りを作る。画面には画面ごとの文が出る(err は生の Error の文を出さない)ので、
// 開発中だけ、足りない env の案内をブラウザのコンソールに 1 回出す(起動時の知らせと pnpm ops setup status は、口 phoneVerification で
// Firebase を選んだ時だけ名前を挙げる。チャットなど直に使う所の分はここでしか分からない)

import { isDevelopment } from "@/lib/appEnv";

import { FirebaseNotConfiguredError } from "../errors";

let warned = false;

/** 投げる誤りを返す(開発中のブラウザなら最初の 1 回だけ console.warn) */
export function firebaseClientNotConfigured(): FirebaseNotConfiguredError {
  const error = new FirebaseNotConfiguredError("client");
  if (!warned && typeof window !== "undefined" && isDevelopment()) {
    warned = true;
    console.warn(`[firebase] ${error.message}`);
  }
  return error;
}
