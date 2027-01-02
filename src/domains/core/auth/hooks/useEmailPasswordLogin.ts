// src/domains/core/auth/hooks/useEmailPasswordLogin.ts
// メール + パスワードのログインの公開 hook。signIn は失敗を投げ、同時に利用者へ出す失敗(failure)を作る(D82 D87):
// - 理由は POST /api/auth/local/login の応答の code(401 account_not_found / wrong_password、403 account_locked + details)
// - ロック中は wrong_password を出さない。文は authConfig.login.texts(残りの分 {minutes})。抜け道 = 再設定(一時のロック)とほかの方法

"use client";

import { useCallback, useRef, useState } from "react";

import { authConfig } from "@/domains/core/auth/config";
import {
  LOGIN_FAILURE_CODES,
  LOGIN_LOCKED_CODE,
  type LoginFailureCode,
  type LoginLockedDetails,
} from "@/domains/core/auth/constants/loginFailure";
import { useAuthSession } from "@/domains/core/auth/hooks/useAuthSession";
import { localLogin } from "@/domains/core/auth/services/client/localLogin";
import { signupErrorOf } from "@/domains/core/auth/services/client/signup";
import { createHttpError, err, normalizeHttpError, type HttpError } from "@/lib/errors";
import { log } from "@/utils/log";

type SignInParams = {
  email: string;
  password: string;
};

/**
 * 利用者へ出すログインの失敗。kind = 理由(locked = ロック中、failed = 理由の分からない失敗・ほかの拒否)。
 * showReset = 再設定への道を出す(アカウントがありパスワードで戻れる時)/ showOtherMeans = ほかの方法の案内を出す(ロック中)
 */
export type LoginFailure = {
  kind: LoginFailureCode | "locked" | "failed";
  message: string;
  showReset: boolean;
  showOtherMeans: boolean;
};

const isFailureCode = (code: string | null): code is LoginFailureCode =>
  code !== null && (LOGIN_FAILURE_CODES as readonly string[]).includes(code);

const lockedDetailsOf = (details: Record<string, unknown> | null): LoginLockedDetails => ({
  permanent: details?.permanent === true,
  minutesLeft: typeof details?.minutesLeft === "number" ? details.minutesLeft : null,
  lockedUntil: typeof details?.lockedUntil === "string" ? details.lockedUntil : null,
});

function lockedFailure(details: LoginLockedDetails): LoginFailure {
  const { texts } = authConfig.login;
  if (details.permanent) {
    // 永続のロックは再設定でも戻らない(security_locked はセッションを出さない)
    return { kind: "locked", message: texts.lockedPermanent, showReset: false, showOtherMeans: false };
  }
  const message =
    details.minutesLeft != null ? texts.locked.replace("{minutes}", String(details.minutesLeft)) : texts.lockedNoTime;
  return { kind: "locked", message, showReset: true, showOtherMeans: true };
}

function codeFailure(code: LoginFailureCode): LoginFailure {
  return {
    kind: code,
    message: authConfig.login.texts.failures[code],
    showReset: code === "wrong_password",
    showOtherMeans: false,
  };
}

/** 投げられた誤りから利用者へ出す失敗を作る */
function loginFailureOf(http: HttpError): LoginFailure {
  const { code, details } = signupErrorOf(http);
  if (code === LOGIN_LOCKED_CODE) return lockedFailure(lockedDetailsOf(details));
  if (isFailureCode(code)) return codeFailure(code);
  // ほかの拒否(使えない状態・ロール)はサーバーの文、無ければ既定の文
  return { kind: "failed", message: err(http, authConfig.login.texts.failed), showReset: false, showOtherMeans: false };
}

type SignInResult = {
  /** 休会中の利用者(復帰の画面へ移す) */
  requiresReactivation: boolean;
};

export function useEmailPasswordLogin() {
  const { refreshSession } = useAuthSession();
  const [isLoading, setIsLoading] = useState(false);
  const [failure, setFailure] = useState<LoginFailure | null>(null);
  const lockRef = useRef(false);
  const signIn = useCallback(
    async ({ email, password }: SignInParams): Promise<SignInResult> => {
      if (lockRef.current) throw createHttpError({ message: "処理中です" });
      lockRef.current = true;
      setIsLoading(true);
      setFailure(null);
      // メールアドレス認証の開始を記録
      log(3, "[useEmailPasswordLogin] signIn: begin", {
        email,
      });

      try {
        const { requiresReactivation } = await localLogin({ email, password });
        // アプリのセッションができたことを記録
        log(3, "[useEmailPasswordLogin] signIn: session created", {
          email,
          requiresReactivation,
        });

        await refreshSession();
        // アプリ側セッション更新の完了を記録
        log(3, "[useEmailPasswordLogin] signIn: session refreshed", {
          email,
        });

        return { requiresReactivation };
      } catch (unknownError) {
        // メールアドレス認証処理で発生した例外内容を記録
        log(3, "[useEmailPasswordLogin] signIn: error", {
          email,
          error: unknownError,
        });
        const http = normalizeHttpError(unknownError, authConfig.login.texts.failed);
        setFailure(loginFailureOf(http));
        throw http;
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

  /** 失敗の知らせを消す(入力を直し始めた時など) */
  const clearFailure = useCallback(() => setFailure(null), []);

  return {
    signIn,
    isLoading,
    /** 直近の失敗(利用者へ出す文と抜け道。成功・次の試行で消える) */
    failure,
    clearFailure,
  } as const;
}
