// src/domains/core/auth/hooks/useFirebaseAuthSync.ts

"use client";

import { useEffect } from "react";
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
 * サインインは同じブラウザの全部のタブが共有し(indexedDB)、開いたままのタブのセッションはほかのタブのログインに付いて来ない。
 * だから別の人かを見るのは、このタブのセッションが決まった時(開いた時・利用者が替わった時)の 1 回だけ。
 * 後から来たサインインはほかのタブの物なので触らない(触ると、外すタブと入り直すタブが終わりなく争う)。
 *
 * root layout（AuthSessionClientProvider）から全ページで呼ばれるため、Firebase 未設定時は
 * 何もしない（`auth` は未設定時に触ると FirebaseNotConfiguredError を投げる Proxy）。
 */
export function useFirebaseAuthSync(user: SessionUser | null) {
  // 同じ人のセッションの取り直し(別のオブジェクト)では見直さない
  const userId = user?.userId ?? null;

  useEffect(() => {
    if (!isFirebaseClientConfigured()) return;

    // どれもこの利用者の分だけの印。前の利用者の同期が途中でも、次の利用者の確かめは飛ばさない
    let isCurrent = true;
    let isFirstState = true;
    let isSyncing = false;

    const sync = async (checksStale: boolean) => {
      const signedInUid = auth.currentUser?.uid;
      const isStale = checksStale && isSessionCopy() && signedInUid !== undefined && signedInUid !== userId;
      // 先に外す: 取り直しに失敗しても、前の人の身元は残さない
      if (isStale) await signOut(auth);
      if (!isCurrent || userId === null || (signedInUid !== undefined && !isStale)) return;

      const token = await fetchFirebaseCustomToken();
      if (!isCurrent) return;
      const { user: signedIn } = await signInWithCustomToken(auth, token);
      // サインインの途中で利用者が替わった(ログアウトなど): 自分が入れた前の人を外す
      if (!isCurrent && auth.currentUser?.uid === signedIn.uid) await signOut(auth);
    };

    const unsubscribe = onAuthStateChanged(auth, async () => {
      const checksStale = isFirstState;
      isFirstState = false;
      if (isSyncing) return;
      isSyncing = true;

      try {
        await sync(checksStale);
      } catch {
        // 黙って失敗する。アプリのログインは Firebase のサインインに頼らない
      } finally {
        isSyncing = false;
      }
    });

    return () => {
      isCurrent = false;
      unsubscribe();
    };
  }, [userId]);
}
