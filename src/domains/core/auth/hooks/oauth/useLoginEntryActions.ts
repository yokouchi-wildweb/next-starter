/**
 * ログインの入口の一覧(部品 LoginEntries)の押した時の流れ
 *
 * - Firebase の OAuth の入口: 設定 oauthFlow が redirect なら入口の href(/signup/oauth)へ移る。
 *   popup なら小窓で済ませ(小窓は利用者の操作の中でしか開けない)、結果で次の画面へ移す:
 *   仮登録した = 本登録へ(遷移ガード経由)/ ログインした = ページの読み直しで戻り先(休会中は復帰画面)
 * - 入口の項目(kind method)は部品がリンクで描く(この hook は通らない)
 * - 小窓の誤り: 開けなかった・失敗した = errorMessage に決まった文言 / 利用者が閉じた = 黙る
 * 部品は描くだけで、遷移の守りと小窓の処理はここに置く(core_ui_guards)。Firebase の入口と一緒にシート 02 で退役する
 */

"use client";

import { useCallback, useState } from "react";

import { authConfig } from "@/domains/core/auth/config";
import type { LoginEntry } from "@/domains/core/auth/services/server/loginEntries";
import { useGuardedNavigation } from "@/lib/transitionGuard";
import { useRouter } from "@/lib/unsavedGuard";
import { reloadTo } from "@/lib/url";

import { resolveOAuthTransition } from "./transition";
import { isPopupBlockedError, isPopupClosedByUserError, useFirebaseOAuthLogin } from "./useFirebaseOAuthLogin";

export type FirebaseLoginEntryItem = Extract<LoginEntry, { kind: "firebase" }>;

export type UseLoginEntryActionsOptions = {
  /** 登録済みの利用者が小窓でログインした後の戻り先(既定 "/") */
  redirectTo?: string;
};

const DEFAULT_REDIRECT_PATH = "/";
const POPUP_BLOCKED_MESSAGE = "ログインの小窓を開けませんでした。ブラウザのポップアップの許可を確かめてください。";
const POPUP_FAILED_MESSAGE = "ログインに失敗しました。しばらくしてからお試しください。";

export function useLoginEntryActions({ redirectTo = DEFAULT_REDIRECT_PATH }: UseLoginEntryActionsOptions = {}) {
  const router = useRouter();
  const { guardedPush } = useGuardedNavigation();
  const { oauthFlow, loginWithPopup } = useFirebaseOAuthLogin();
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // 小窓の方式: 押した時に開き、結果で次の画面へ移す(/signup/oauth の流れと同じ行き先)
  const loginByPopup = useCallback(
    async (entry: FirebaseLoginEntryItem) => {
      setPending(true);
      setErrorMessage(null);
      try {
        const result = await loginWithPopup(entry.providerType);
        const transition = resolveOAuthTransition(
          result.outcome,
          result.outcome === "alreadyRegistered" && result.requiresReactivation,
          { afterVerificationPath: authConfig.signup.afterVerificationPath, redirectTo },
        );
        if (!transition) return;
        if (transition.kind === "push") guardedPush(transition.path);
        else reloadTo(transition.path);
      } catch (error) {
        if (isPopupClosedByUserError(error)) return;
        setErrorMessage(isPopupBlockedError(error) ? POPUP_BLOCKED_MESSAGE : POPUP_FAILED_MESSAGE);
      } finally {
        setPending(false);
      }
    },
    [loginWithPopup, redirectTo, guardedPush],
  );

  /** Firebase の入口を押した: popup なら小窓、redirect なら入口の href へ */
  const openFirebaseEntry = useCallback(
    (entry: FirebaseLoginEntryItem) => {
      if (oauthFlow === "popup") {
        void loginByPopup(entry);
        return;
      }
      router.push(entry.href);
    },
    [oauthFlow, loginByPopup, router],
  );

  return { openFirebaseEntry, pending, errorMessage } as const;
}
