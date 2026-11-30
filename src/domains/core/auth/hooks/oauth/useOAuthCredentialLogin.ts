/**
 * Firebase の OAuth で得た資格(UserCredential)からアプリのログイン・仮登録を済ませるフック(小窓の方式 useFirebaseOAuthLogin が使う)
 *
 * 認証情報の抽出 → 利用者の存在の確認 → 登録済みならセッション(知らせ alreadyRegistered)、未登録なら仮登録
 * (409 = 直前に登録済みになった → 登録済みとして)。提供元は呼ぶたびの引数(1 つの画面に複数のボタン)。
 * 失敗したら Firebase のサインインを必ず解く(アプリのセッション・仮登録が断られた時に Firebase のセッションだけが残ると、
 * 次の本登録のフォームが別のアカウントの資格で送られる)。移る先(読み直し・/reactivate)は呼び手の画面が決める。
 * リダイレクトの方式は /signup/oauth の useOAuthPhase(同じ順の後処理)。Firebase の OAuth の入口と一緒にシート 02 で退役する
 */

"use client";

import { useCallback } from "react";
import { signOut, type UserCredential } from "firebase/auth";

import { useAuthSession } from "@/domains/core/auth/hooks/useAuthSession";
import { usePreRegistration } from "@/domains/core/auth/hooks/usePreRegistration";
import { createFirebaseSession } from "@/domains/core/auth/services/client/firebaseSession";
import { extractOAuthCredential } from "@/domains/core/auth/utils/extractOAuthCredential";
import { useExists } from "@/domains/core/user/hooks/useExists";
import type { UserProviderType } from "@/domains/core/user/types";
import { isHttpError } from "@/lib/errors";
import { auth } from "@/lib/firebase/client";
import { log } from "@/utils/log";

import type { OAuthCredentialInfo } from "./types";

/** 済ませた結果: completed = 仮登録した(本登録へ)/ alreadyRegistered = 登録済みでログインした */
export type OAuthLoginResult =
  | { outcome: "completed" }
  | { outcome: "alreadyRegistered"; requiresReactivation: boolean };

export function useOAuthCredentialLogin() {
  const { check: checkUserExistence } = useExists();
  const { preRegister } = usePreRegistration();
  const { refreshSession } = useAuthSession();

  const loginAsExistingUser = useCallback(
    async (provider: UserProviderType, credentialInfo: OAuthCredentialInfo): Promise<OAuthLoginResult> => {
      const { requiresReactivation } = await createFirebaseSession({
        providerType: provider,
        providerUid: credentialInfo.firebaseUid,
        idToken: credentialInfo.idToken,
        // 登録済みとしてログインした知らせ(読み直しの後に出る。useOAuthRegistration と同じ)
        announce: "alreadyRegistered",
      });
      await refreshSession();
      return { outcome: "alreadyRegistered", requiresReactivation };
    },
    [refreshSession],
  );

  const completeLogin = useCallback(
    async (provider: UserProviderType, credential: UserCredential): Promise<OAuthLoginResult> => {
      try {
        const credentialInfo = await extractOAuthCredential(credential);
        const { exists: isRegistered } = await checkUserExistence(provider, credentialInfo.firebaseUid);
        if (isRegistered) return await loginAsExistingUser(provider, credentialInfo);
        try {
          await preRegister({
            providerType: provider,
            providerUid: credentialInfo.firebaseUid,
            idToken: credentialInfo.idToken,
            email: credentialInfo.email ?? undefined,
          });
          return { outcome: "completed" };
        } catch (error) {
          if (isHttpError(error) && error.status === 409) {
            log(3, "[useOAuthCredentialLogin] registration conflicted. retry as already registered", { provider });
            return await loginAsExistingUser(provider, credentialInfo);
          }
          throw error;
        }
      } catch (error) {
        await signOut(auth).catch((signOutError) => {
          log(3, "[useOAuthCredentialLogin] signOut after failure failed", { provider, error: signOutError });
        });
        throw error;
      }
    },
    [checkUserExistence, preRegister, loginAsExistingUser],
  );

  return { completeLogin } as const;
}
