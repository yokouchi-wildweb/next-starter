// src/domains/core/auth/hooks/useFirebaseAuthSync.ts

"use client";

import { useEffect, useRef } from "react";
import { onAuthStateChanged, signInWithCustomToken, signOut } from "firebase/auth";

import { auth, isFirebaseClientConfigured } from "@/lib/firebase/client";
import { authClientBackendStatus } from "@/lib/authBackend/client";
import type { SessionUser } from "@/domains/core/auth/entities/session";
import { fetchFirebaseCustomToken } from "@/domains/core/auth/services/client/firebaseToken";

/**
 * 既定の Firebase アプリのログインが、アプリのセッションの写し(カスタムトークン、uid = users.id)だけか。
 * 口 auth の実装が firebase なら、同じアプリに一般の利用者の提供元のログイン(uid = 提供元の id)が入り、ログアウトも口が行う
 */
const isSessionCopy = (): boolean => authClientBackendStatus.selected !== "firebase";

/**
 * Firebase Auth の状態を監視し、ローカルセッションとの不整合を自動修復するフック。
 *
 * - セッションあり & Firebase Auth なし(例: ログイン直後にブラウザがクラッシュした場合): カスタムトークンを取り直してサインインする
 * - Firebase Auth がセッションの写しだけの時(口 auth が firebase でない): 口のログアウトは Firebase に触れず、サインインはブラウザに残る。
 *   前の人の身元(管理者なら admin のクレームつき)を次の人に渡さないよう、別の人ならサインインし直し、セッションが無ければサインアウトする
 *
 * root layout（AuthSessionClientProvider）から全ページで呼ばれるため、Firebase 未設定時は
 * 何もしない（`auth` は未設定時に触ると FirebaseNotConfiguredError を投げる Proxy）。
 */
export function useFirebaseAuthSync(user: SessionUser | null) {
  // 同期処理中のフラグ（重複実行を防止）
  const isSyncingRef = useRef(false);

  useEffect(() => {
    if (!isFirebaseClientConfigured()) return;

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      const isStale = isSessionCopy() && firebaseUser !== null && firebaseUser.uid !== user?.userId;
      const isMissing = user !== null && !firebaseUser;
      if ((!isStale && !isMissing) || isSyncingRef.current) return;
      isSyncingRef.current = true;

      try {
        // 先に外す: 取り直しに失敗しても、前の人の身元は残さない
        if (isStale) await signOut(auth);
        if (user) await signInWithCustomToken(auth, await fetchFirebaseCustomToken());
      } catch {
        // サイレントに失敗。Storage 使用時にエラーが表示される。
      } finally {
        isSyncingRef.current = false;
      }
    });

    return unsubscribe;
  }, [user]);
}
