// src/domains/auth/hooks/useEmailPasswordLogin.ts

"use client";

import { useCallback, useRef, useState } from "react";

import { useAuthSession } from "@/domains/core/auth/hooks/useAuthSession";
import { createFirebaseSession } from "@/domains/core/auth/services/client/firebaseSession";
import { getAuthClientOperations, toAuthHttpError } from "@/domains/core/auth/services/client/authClientPort";
import type { AuthClientSession } from "@/lib/authBackend/client";
import { log } from "@/utils/log";
import type { UserProviderType } from "@/domains/core/user/types";

const EMAIL_PROVIDER: UserProviderType = "email";

type SignInParams = {
  email: string;
  password: string;
};

type SignInResult = {
  /** 提供元(local ならアプリ)でログインしたアカウント */
  session: AuthClientSession;
  requiresReactivation: boolean;
};

export function useEmailPasswordLogin() {
  const { refreshSession } = useAuthSession();
  const [isLoading, setIsLoading] = useState(false);
  const lockRef = useRef(false);
  const signIn = useCallback(
    async ({ email, password }: SignInParams): Promise<SignInResult> => {
      if (lockRef.current) throw new Error("処理中です");
      lockRef.current = true;
      setIsLoading(true);
      // メールアドレス認証の開始を記録
      log(3, "[useEmailPasswordLogin] signIn: begin", {
        email,
      });

      const ops = getAuthClientOperations();
      // 提供元でのサインインが成功したかどうか（失敗時の後始末の判定に使う。トークンを得た時だけ立つ）
      let providerSignedIn = false;

      try {
        const { session, idToken, app } = await ops.signInWithPassword({ email, password });
        // 認証の口で資格情報を確かめられたことを記録
        log(3, "[useEmailPasswordLogin] signIn: credential acquired", {
          email,
          userUid: session.accountId,
        });

        let requiresReactivation: boolean;
        if (idToken === null) {
          // 実装がもうアプリのセッションを作った(local)。再開が要るかは自前のログイン API の応答から読む
          requiresReactivation = app?.requiresReactivation ?? false;
        } else {
          providerSignedIn = true;
          // 取得したIDトークンの概要を記録
          log(3, "[useEmailPasswordLogin] signIn: id token acquired", {
            email,
            idTokenPreview: `${idToken.slice(0, 10)}...`,
          });

          ({ requiresReactivation } = await createFirebaseSession({
            providerType: EMAIL_PROVIDER,
            providerUid: session.accountId,
            idToken,
          }));
          // Firebaseセッション生成の成功を記録
          log(3, "[useEmailPasswordLogin] signIn: firebase session created", {
            email,
            providerUid: session.accountId,
            requiresReactivation,
          });
        }

        await refreshSession();
        // アプリ側セッション更新の完了を記録
        log(3, "[useEmailPasswordLogin] signIn: session refreshed", {
          email,
        });

        return { session, requiresReactivation };
      } catch (unknownError) {
        // メールアドレス認証処理で発生した例外内容を記録
        log(3, "[useEmailPasswordLogin] signIn: error", {
          email,
          error: unknownError,
        });
        // 提供元のサインイン成功後にアプリセッション発行が失敗した場合（退会済み 403 等）、
        // 提供元のクライアントセッションだけが残ると、以後の本登録フォームが
        // 別アカウントの資格情報で送信される事故につながるため必ずサインアウトする。
        // 提供元のサインイン自体が失敗した場合は他フローのセッションに触れない。
        if (providerSignedIn) {
          await ops.signOut().catch((signOutError) => {
            log(3, "[useEmailPasswordLogin] signIn: signOut after failure failed", {
              email,
              error: signOutError,
            });
          });
        }
        throw toAuthHttpError(unknownError, "ログインに失敗しました");
      } finally {
        // 状態復旧処理の開始を記録
        log(3, "[useEmailPasswordLogin] signIn: cleanup", {
          email,
        });
        lockRef.current = false;
        setIsLoading(false);
      }
    },
    [refreshSession],
  );

  return {
    signIn,
    isLoading,
  } as const;
}
