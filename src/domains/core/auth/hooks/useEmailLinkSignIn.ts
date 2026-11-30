// src/domains/auth/hooks/useEmailLinkSignIn.ts

"use client";

// メールリンクでサインインするためのカスタムフック
import { useCallback, useState } from "react";

import { getAuthClientOperations, toAuthHttpError } from "@/domains/core/auth/services/client/authClientPort";
import { HttpError } from "@/lib/errors";

/**
 * メールリンクサインイン用のフック
 */
export function useEmailLinkSignIn() {
  const [loading, setLoading] = useState(false); // リクエストの進捗を管理
  const [error, setError] = useState<HttpError | null>(null); // 発生したエラーを保持

  const signIn = useCallback(
    async (email: string, link?: string) => {
      setLoading(true); // 呼び出し直後にローディングを開始
      setError(null); // 前回のエラーをリセット

      try {
        const url = link ?? window.location.href; // 指定が無ければ現在の URL を使う
        const ops = getAuthClientOperations();
        if (!ops.isEmailSignInLink(url)) {
          throw new HttpError({ message: "メールリンクが無効です" }); // 無効なリンクなら統一エラーとして扱う
        }
        try {
          await ops.signInWithEmailLink({ email, url }); // 認証の口に委譲
        } catch (signInError) {
          throw toAuthHttpError(signInError, "メールリンクでのサインインに失敗しました"); // 例外は HttpError へ正規化
        }
      } catch (err) {
        setError(err as HttpError); // HttpError をそのまま保持
        throw err; // 呼び出し元にもエラーを伝搬
      } finally {
        setLoading(false); // 成否にかかわらずローディングを終了
      }
    },
    [],
  );

  return { signIn, loading, error } as const; // シンプルに必要な値のみ返す
}
