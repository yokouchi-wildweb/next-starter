// src/lib/firebase/server/authAdmin.ts
// Firebase Admin Auth ユーザー管理メソッド

import { firebaseConfig } from "../config";
import { hasFirebaseErrorCode } from "../errors";
import { getServerAuth } from "./app";

/** アカウントを持つプロジェクトの ID(設定の値。空なら null)。Admin SDK を起こさないので、鍵の誤りで投げない */
export function firebaseProjectId(): string | null {
  return firebaseConfig.projectId || null;
}

/**
 * Firebase Auth ユーザーを削除
 * ハードデリート時に使用
 * @param uid Firebase Auth の UID（身元の subject）
 */
export async function deleteAuthUser(uid: string): Promise<void> {
  const auth = getServerAuth();
  try {
    await auth.deleteUser(uid);
  } catch (error) {
    if (hasFirebaseErrorCode(error, "auth/user-not-found")) {
      // uid は書かない(カスタムトークンのアカウントでは users.id そのもの)
      console.warn("Firebase Auth user already removed");
      return;
    }
    throw error;
  }
}
