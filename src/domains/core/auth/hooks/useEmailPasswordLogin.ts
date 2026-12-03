// src/domains/core/auth/hooks/useEmailPasswordLogin.ts
// メール + パスワードのログインの公開 hook。signIn は失敗を投げ、同時に利用者へ出す失敗(failure)を作る(D82 D87):
// - 自前のパスワード: 応答の code(401 account_not_found / wrong_password、403 account_locked + details)
// - 選んだ実装(Firebase など)が資格を断った: POST /api/auth/password/account-status で理由を聞く / 提供元のロック(auth/too-many-requests)= 分の無いロック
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
import { createFirebaseSession } from "@/domains/core/auth/services/client/firebaseSession";
import { getAuthClientOperations, providerErrorCode, toAuthHttpError } from "@/domains/core/auth/services/client/authClientPort";
import { fetchAccountStatus } from "@/domains/core/auth/services/client/passwordReset";
import { signupErrorOf } from "@/domains/core/auth/services/client/signup";
import { AuthCredentialRejectedError, type AuthClientSession } from "@/lib/authBackend/client";
import { err, type HttpError } from "@/lib/errors";
import { log } from "@/utils/log";
import type { UserProviderType } from "@/domains/core/user/types";

const EMAIL_PROVIDER: UserProviderType = "email";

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

/** 提供元が試行の多さで断った名前(Firebase。残りの分は分からない) */
const PROVIDER_TOO_MANY = "auth/too-many-requests";

const isFailureCode = (code: string | null): code is LoginFailureCode =>
  code !== null && (LOGIN_FAILURE_CODES as readonly string[]).includes(code);

const lockedDetailsOf = (details: Record<string, unknown> | null): LoginLockedDetails => ({
  permanent: details?.permanent === true,
  minutesLeft: typeof details?.minutesLeft === "number" ? details.minutesLeft : null,
  lockedUntil: typeof details?.lockedUntil === "string" ? details.lockedUntil : null,
});

function lockedFailure(details: LoginLockedDetails | null): LoginFailure {
  const { texts } = authConfig.login;
  if (details?.permanent) {
    // 永続のロックは再設定でも戻らない(security_locked はセッションを出さない)
    return { kind: "locked", message: texts.lockedPermanent, showReset: false, showOtherMeans: false };
  }
  const message =
    details?.minutesLeft != null ? texts.locked.replace("{minutes}", String(details.minutesLeft)) : texts.lockedNoTime;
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

/** 投げられた誤りから利用者へ出す失敗を作る(選んだ実装が資格を断った時は理由をサーバーに聞く) */
async function loginFailureOf(error: unknown, email: string, http: HttpError): Promise<LoginFailure> {
  const { code, details } = signupErrorOf(http);
  if (code === LOGIN_LOCKED_CODE) return lockedFailure(lockedDetailsOf(details));
  if (isFailureCode(code)) return codeFailure(code);
  if (providerErrorCode(error) === PROVIDER_TOO_MANY) return lockedFailure(null);
  if (error instanceof AuthCredentialRejectedError) {
    try {
      return codeFailure(await fetchAccountStatus(email));
    } catch {
      return { kind: "failed", message: authConfig.login.texts.failed, showReset: false, showOtherMeans: false };
    }
  }
  // ほかの拒否(使えない状態・ロール)はサーバーの文、無ければ既定の文
  return { kind: "failed", message: err(http, authConfig.login.texts.failed), showReset: false, showOtherMeans: false };
}

type SignInResult = {
  /** 提供元(local ならアプリ)でログインしたアカウント */
  session: AuthClientSession;
  requiresReactivation: boolean;
};

export function useEmailPasswordLogin() {
  const { refreshSession } = useAuthSession();
  const [isLoading, setIsLoading] = useState(false);
  const [failure, setFailure] = useState<LoginFailure | null>(null);
  const lockRef = useRef(false);
  const signIn = useCallback(
    async ({ email, password }: SignInParams): Promise<SignInResult> => {
      if (lockRef.current) throw new Error("処理中です");
      lockRef.current = true;
      setIsLoading(true);
      setFailure(null);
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
        const http = toAuthHttpError(unknownError, authConfig.login.texts.failed);
        setFailure(await loginFailureOf(unknownError, email, http));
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
