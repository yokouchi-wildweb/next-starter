// src/domains/core/auth/services/client/passwordReset.ts
// パスワードの再設定とログインの失敗の理由の client サービス(auth.reset、D79 D80 D82)。
// - sendPasswordResetLink: 再設定のリンクを送る(POST /api/auth/password/forgot)。パスワードを持つアカウントが無い = 404 code account_not_found・
//   送り直しが早い = 429 code link_resend_too_soon(本文の retryAfterSeconds)・宛先ごとの上限 = 429 link_email_limited
// - completePasswordReset: リンクの値と新しいパスワードで設定する(POST /api/auth/password/reset、リンクを使い切るのはこの POST だけ D65)。
//   成功でセッションの Cookie が置かれ、行き先を返す。使えないリンク = 400 link_invalid
// - fetchAccountStatus: 選んだ実装(Firebase など)のパスワードを断られた後に理由を聞く(POST /api/auth/password/account-status)
// 誤りは normalizeHttpError を通した HttpError(本文の code は signupErrorOf、retryAfterSeconds は retryAfterSecondsOf で読む)

"use client";

import axios from "axios";

import type { LoginFailureCode } from "@/domains/core/auth/constants/loginFailure";
import { isHttpError, normalizeHttpError } from "@/lib/errors";

export type SendPasswordResetLinkInput = {
  email: string;
  /** 再設定の後に戻すサイト内のパス(リンクの値が運ぶ。省略 = 再設定の既定) */
  destination?: string | null;
};

export type CompletePasswordResetResult = {
  /** 再設定の後の行き先(リンクが運んだ物、無ければ null) */
  destination: string | null;
  requiresReactivation: boolean;
};

export async function sendPasswordResetLink({ email, destination }: SendPasswordResetLinkInput): Promise<void> {
  try {
    await axios.post("/api/auth/password/forgot", destination ? { email, destination } : { email });
  } catch (error) {
    throw normalizeHttpError(error, "パスワード再設定メールの送信に失敗しました");
  }
}

export async function completePasswordReset(input: { token: string; password: string }): Promise<CompletePasswordResetResult> {
  try {
    const { data } = await axios.post<CompletePasswordResetResult>("/api/auth/password/reset", input);
    return data;
  } catch (error) {
    throw normalizeHttpError(error, "パスワードの再設定に失敗しました");
  }
}

export async function fetchAccountStatus(email: string): Promise<LoginFailureCode> {
  try {
    const { data } = await axios.post<{ code: LoginFailureCode }>("/api/auth/password/account-status", { email });
    return data.code;
  } catch (error) {
    throw normalizeHttpError(error, "ログインに失敗しました");
  }
}

/** 429 link_resend_too_soon の本文の retryAfterSeconds(無ければ null) */
export function retryAfterSecondsOf(error: unknown): number | null {
  if (!isHttpError(error)) return null;
  const value = (error.responseData as { retryAfterSeconds?: unknown } | undefined)?.retryAfterSeconds;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
