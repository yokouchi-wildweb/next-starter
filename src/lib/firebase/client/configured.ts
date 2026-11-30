// src/lib/firebase/client/configured.ts
// client の「設定済み」の判定だけ(純粋: SDK を読まず初期化しない)。入口 "." と "./client" の両方が出す(サーバーの起動時の知らせも読む)

import { firebaseConfig } from "../config";
import { isClientConfigComplete } from "./options";

/**
 * クライアント側 Firebase が設定済み（API key と projectId が非空）かどうか。
 *
 * `pnpm ops setup env` 直後は NEXT_PUBLIC_FIREBASE_* が全て空で、その状態でも dev サーバーが
 * 起動しトップページが表示できることを手順書で約束している。root layout に常時マウントされる
 * 経路（useFirebaseAuthSync / analytics）はこの判定で Firebase への接触をスキップする。
 *
 * 値は上書き src/config/lib/firebase.config.ts の NEXT_PUBLIC_* から(ビルド時に埋め込まれる)。
 */
export const isFirebaseClientConfigured = (): boolean => isClientConfigComplete(firebaseConfig);
