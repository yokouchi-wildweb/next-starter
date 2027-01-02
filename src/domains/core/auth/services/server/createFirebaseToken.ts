// src/domains/core/auth/services/server/createFirebaseToken.ts

import { getServerAuth, isFirebaseServerConfigured } from "@/lib/firebase/server";
import type { SessionUser } from "@/domains/core/auth/entities/session";
import { getRoleCategory } from "@/domains/core/user/constants";

/**
 * カスタムトークンのアカウント(Firebase の uid = users.id)が作られうるか = Firebase のサーバーの鍵がある(選んだ認証の実装に依らない)。
 * 発行する道(この関数の route・localLogin)と物理削除で消す道(plugs/userLifecycle/firebaseAccounts)が同じ答えを読む。鍵の有無だけ(SDK を初期化しない)
 */
export const customTokenAccountsExist = (): boolean => isFirebaseServerConfigured();

/**
 * セッションユーザーに対して Firebase カスタムトークンを発行する。
 * 既定の Firebase アプリ(useFirebaseAuthSync)と chatRoom 専用のアプリが、セッションの写し(uid = users.id)としてサインインするのに使う。
 * ファイルの保存と読み取りには使わない(storage.rules は全部を断り、判定はアプリのサーバーだけが行う)。
 */
export async function createFirebaseToken(user: SessionUser): Promise<string> {
  const firebaseCustomToken = await getServerAuth().createCustomToken(
    user.userId,
    { admin: getRoleCategory(user.role) === "admin" },
  );

  return firebaseCustomToken;
}
