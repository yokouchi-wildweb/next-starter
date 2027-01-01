// src/lib/firebase/index.ts
// 入口 "."(client と server の両方で読める): client の設定済みの判定(純粋、SDK を読まない)・未設定のエラー・Firebase のエラーの判定・鍵の JSON の正規化・
// パスワードのハッシュの鍵(呼ぶのはサーバーだけ。Admin SDK を読まずに済むようここに置く)・設定の型。
// SDK を読み込む物は "./client"(ブラウザの SDK)と "./server"(Admin SDK)。
export {
  FirebaseNotConfiguredError,
  hasFirebaseErrorCode,
} from "./errors";
export { firebaseClientMissing, isFirebaseClientConfigured } from "./client/configured";
export type { FirebaseClientRequiredKey } from "./client/options";
export { normalizeJsonString } from "./serviceAccountKey";
export { firebasePasswordHashKeys } from "./config";
export type { FirebaseConfig, FirebaseOverride, FirebasePasswordHashKeys, FirebasePublicConfig, FirebaseServerConfig } from "./config";
