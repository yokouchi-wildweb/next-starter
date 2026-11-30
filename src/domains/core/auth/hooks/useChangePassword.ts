// src/domains/core/auth/hooks/useChangePassword.ts

"use client";

import { useState, useCallback, useRef } from "react";
import { getAuthClientOperations, providerErrorCode } from "@/domains/core/auth/services/client/authClientPort";
import { AuthCredentialRejectedError } from "@/lib/authBackend/client";

type UseChangePasswordParams = {
  email: string | null;
};

type UseChangePasswordReturn = {
  changePassword: (currentPassword: string, newPassword: string) => Promise<boolean>;
  isLoading: boolean;
  error: string | null;
  isSuccess: boolean;
  reset: () => void;
};

/**
 * メール認証ユーザーのパスワードを変更するフック(認証の口の changePassword: 今のパスワードで確かめ直してから変える)
 */
export function useChangePassword({ email }: UseChangePasswordParams): UseChangePasswordReturn {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);
  const lockRef = useRef(false);

  const reset = useCallback(() => {
    setError(null);
    setIsSuccess(false);
  }, []);

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string): Promise<boolean> => {
      if (lockRef.current) return false;
      lockRef.current = true;
      setIsLoading(true);
      setError(null);
      setIsSuccess(false);

      try {
        if (!email) {
          throw new Error("メールアドレスが設定されていません");
        }

        // 現在のパスワードで確かめ直してから新しいパスワードに更新
        await getAuthClientOperations().changePassword({ email, currentPassword, newPassword });

        setIsSuccess(true);
        return true;
      } catch (err) {
        const errorMessage = getChangePasswordErrorMessage(err);
        setError(errorMessage);
        return false;
      } finally {
        lockRef.current = false;
        setIsLoading(false);
      }
    },
    [email]
  );

  return {
    changePassword,
    isLoading,
    error,
    isSuccess,
    reset,
  };
}

/**
 * 認証の口の誤り(提供元の誤りの名前は providerErrorCode で読む)を日本語メッセージに変換
 */
function getChangePasswordErrorMessage(err: unknown): string {
  const code = providerErrorCode(err);
  if (err instanceof AuthCredentialRejectedError || code === "auth/wrong-password" || code === "auth/invalid-credential") {
    return "現在のパスワードが正しくありません";
  }
  if (code === "auth/weak-password") {
    return "新しいパスワードが弱すぎます。6文字以上で設定してください";
  }
  if (code === "auth/requires-recent-login") {
    return "セキュリティのため、再度ログインしてからお試しください";
  }
  if (code === "auth/too-many-requests") {
    return "試行回数が多すぎます。しばらく時間をおいてからお試しください";
  }
  if (code === "auth/network-request-failed") {
    return "ネットワークエラーが発生しました。接続を確認してください";
  }
  if (err instanceof Error) {
    return err.message;
  }

  return "パスワードの変更に失敗しました";
}
