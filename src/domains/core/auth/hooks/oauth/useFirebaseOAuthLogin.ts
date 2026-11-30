/**
 * Firebase の OAuth の入口の進め方(設定 authConfig.oauthFlow)と小窓の方式のログイン
 *
 * - oauthFlow "redirect"(既定): 画面は入口の href(/signup/oauth?provider=…)へ移る。戻りは useOAuthPhase
 * - oauthFlow "popup": 画面はボタンを押した時に loginWithPopup(providerType) を呼ぶ(小窓は利用者の操作の中でしか開けない)。
 *   結果 completed = 仮登録した(本登録へ)/ alreadyRegistered = ログインした(requiresReactivation なら /reactivate)。移る先は画面が決める
 * - 小窓の誤り: isPopupBlockedError(開けなかった)・isPopupClosedByUserError(利用者が閉じた。黙ってよい)
 * Firebase の OAuth の入口と一緒にシート 02 で退役する(oauthFlow も消える)
 */

"use client";

import { useCallback } from "react";
import { signInWithPopup } from "firebase/auth";

import { authConfig } from "@/domains/core/auth/config";
import { createOAuthProvider } from "@/domains/core/auth/utils/createOAuthProvider";
import { auth } from "@/lib/firebase/client";
import { log } from "@/utils/log";
import type { UserProviderType } from "@/domains/core/user/types";

import { useOAuthCredentialLogin, type OAuthLoginResult } from "./useOAuthCredentialLogin";

export type { OAuthLoginResult } from "./useOAuthCredentialLogin";

/** 小窓を開けなかった(ブラウザが止めた) */
export function isPopupBlockedError(error: unknown): boolean {
  return firebaseErrorCode(error) === "auth/popup-blocked";
}

/** 利用者が小窓を閉じた・前の小窓の要求を取り消した(誤りとして出さなくてよい) */
export function isPopupClosedByUserError(error: unknown): boolean {
  const code = firebaseErrorCode(error);
  return code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request";
}

function firebaseErrorCode(error: unknown): string | null {
  return typeof error === "object" && error !== null && typeof (error as { code?: unknown }).code === "string"
    ? (error as { code: string }).code
    : null;
}

export function useFirebaseOAuthLogin() {
  const { oauthFlow } = authConfig;
  const { completeLogin } = useOAuthCredentialLogin();

  const loginWithPopup = useCallback(
    async (providerType: UserProviderType): Promise<OAuthLoginResult> => {
      if (oauthFlow !== "popup") {
        throw new Error("oauthFlow が popup ではありません(redirect は入口の href へ移る)");
      }
      // 提供元はログインの時に引数で受ける(1 つの画面に複数のボタン)
      const authProvider = createOAuthProvider(providerType);
      if (!authProvider) {
        throw new Error(`未対応の提供元です: ${providerType}`);
      }
      log(3, "[useFirebaseOAuthLogin] opening popup", { providerType });
      const credential = await signInWithPopup(auth, authProvider);
      return completeLogin(providerType, credential);
    },
    [oauthFlow, completeLogin],
  );

  return { oauthFlow, loginWithPopup } as const;
}
