// src/domains/core/auth/services/client/authClientPort.ts
// 認証の口の画面の側(@/lib/authBackend/client)をこのドメインのアプリのセッションの操作で束ねる、ただ 1 つの所。
// フック(auth・phoneVerification)は画面の側の口の操作をここからだけ得る。
// - 選んだ実装が local: パスワードのログイン = 自前のログイン API(localLogin)、ログアウト = logout
// - 選んだ実装が firebase: 渡した操作は使わない(提供元でログインし、トークンをサーバーでアプリのセッションに替える)

"use client";

import {
  AuthCredentialRejectedError,
  getAuthClientAdapter,
  type AuthClientAppSession,
  type AuthClientOperations,
} from "@/lib/authBackend/client";
import { HttpError, isHttpError, normalizeHttpError } from "@/lib/errors";

import { localLogin, type LocalLoginResponse } from "./localLogin";
import { logout } from "./logout";

/** 自前のログイン API が資格を拒んだ時の状態 */
const UNAUTHORIZED = 401;

/**
 * アプリのセッションの操作(local の実装が使う)。ログインの結果は自前のログイン API の応答をそのまま返す
 * (requiresReactivation などを呼び手が AuthClientSignIn.app から読む)
 */
const appSession: AuthClientAppSession<LocalLoginResponse> = {
  async signInWithPassword(input) {
    try {
      const response = await localLogin(input);
      return {
        session: { accountId: response.user.providerUid ?? response.user.userId, email: input.email, phoneNumber: null },
        result: response,
      };
    } catch (error) {
      // 資格の拒否は口の誤りにする(サーバーの文言は cause の HttpError に残る: toAuthHttpError が取り出す)
      if (isHttpError(error) && error.status === UNAUTHORIZED) throw new AuthCredentialRejectedError({ cause: error });
      throw error;
    }
  },
  signOut: () => logout(),
};

/** 選択表が選んだ実装の画面の側の操作(呼ぶたびに今の実装で束ねる: テストの差し替え口がそのまま効く) */
export function getAuthClientOperations(): AuthClientOperations<LocalLoginResponse> {
  return getAuthClientAdapter().bind(appSession);
}

/**
 * 提供元の誤りの名前(Firebase の auth/… 等)。口の誤りは元の誤りを cause に持つので、誤り自身か cause の code を読む。
 * 無ければ null。フックの文言の表はこの名前で引く
 */
export function providerErrorCode(error: unknown): string | null {
  const codeOf = (value: unknown) => {
    const code = (value as { code?: unknown } | null | undefined)?.code;
    return typeof code === "string" ? code : null;
  };
  return codeOf(error) ?? codeOf((error as { cause?: unknown } | null | undefined)?.cause);
}

/** 画面に出す HttpError にする: cause が HttpError(サーバーの文言)ならそれを、ほかは fallback で正規化する */
export function toAuthHttpError(error: unknown, fallback: string): HttpError {
  const cause = (error as { cause?: unknown } | null | undefined)?.cause;
  if (!isHttpError(error) && isHttpError(cause)) return cause;
  return normalizeHttpError(error, fallback);
}
