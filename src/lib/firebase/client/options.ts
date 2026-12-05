// src/lib/firebase/client/options.ts
// 公開の設定(FirebasePublicConfig)から client の SDK に渡す形を作る純粋な関数。SDK を初期化しない(テストが直に読む)

import type { FirebaseOptions } from "firebase/app";

import type { FirebasePublicConfig } from "../config";

/** 公開の設定から SDK の initializeApp に渡す形を作る(測定 ID が空なら渡さない) */
export function firebaseClientOptions(config: FirebasePublicConfig): FirebaseOptions {
  return {
    apiKey: config.apiKey,
    authDomain: config.authDomain,
    projectId: config.projectId,
    storageBucket: config.storageBucket,
    messagingSenderId: config.messagingSenderId,
    appId: config.appId,
    measurementId: config.measurementId || undefined,
  };
}

/** client の「設定済み」に要る公開の値の鍵(SDK の設定の 6 つ。測定 ID は任意なので入れない) */
export const FIREBASE_CLIENT_REQUIRED_KEYS = [
  "apiKey",
  "authDomain",
  "projectId",
  "storageBucket",
  "messagingSenderId",
  "appId",
] as const satisfies readonly (keyof FirebasePublicConfig)[];

/** client の「設定済み」に要る公開の値の鍵の 1 つ */
export type FirebaseClientRequiredKey = (typeof FIREBASE_CLIENT_REQUIRED_KEYS)[number];

/** 要る公開の値のうち空(空白だけも空)の鍵。並びは FIREBASE_CLIENT_REQUIRED_KEYS の順 */
export function missingClientConfig(config: FirebasePublicConfig): FirebaseClientRequiredKey[] {
  return FIREBASE_CLIENT_REQUIRED_KEYS.filter((key) => config[key].trim().length === 0);
}

/** 公開の設定が揃っている(要る 6 つが非空)か = client の「設定済み」 */
export function isClientConfigComplete(config: FirebasePublicConfig): boolean {
  return missingClientConfig(config).length === 0;
}
