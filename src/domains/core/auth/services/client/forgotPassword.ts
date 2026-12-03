// src/domains/core/auth/services/client/forgotPassword.ts

"use client";

import axios from "axios";

import { normalizeHttpError } from "@/lib/errors";

const ENDPOINT = "/api/auth/password/forgot";

/**
 * パスワード再設定メールの送信をサーバーに頼みます(destination = 再設定の後に戻す道、省略 = 画面の既定)。
 * 失敗は HttpError(サーバーの message を優先)で投げます。パスワードを持つアカウントが無い = 404 code account_not_found
 * (『このメールアドレスのアカウントはありません』、D79)・送り直しが早い = 429 link_resend_too_soon
 */
export async function sendPasswordResetEmail(email: string, destination?: string | null): Promise<void> {
  try {
    await axios.post(ENDPOINT, destination ? { email, destination } : { email });
  } catch (error) {
    throw normalizeHttpError(error, "パスワード再設定メールの送信に失敗しました");
  }
}
