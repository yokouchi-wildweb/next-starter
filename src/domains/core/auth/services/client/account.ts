// src/domains/core/auth/services/client/account.ts
// 本人のアカウントの client サービス(auth.account、02-7、指令 32 のルート)。
// - requestEmailChange: 新しいアドレスへ確かめのリンクを送る(POST /api/me/email/change。メールの無い人の『メールを登録』も同じ)。
//   400 email_unchanged / 409 email_taken / 429 link_resend_too_soon(本文の retryAfterSeconds)・link_email_limited
// - continueEmailChangeLink: リンクの着地の『続ける』(POST /api/auth/links/email-change。セッションは要らない)→ { next, email }。
//   400 link_invalid / 409 email_taken
// - setOwnPassword: パスワードを持たない人が足す(POST /api/me/password/set)。409 password_exists / 400 email_required・account_taken(409)
// - changeOwnPassword: 今のパスワード(自前 = currentPassword / 提供元 = currentIdToken)で変える(POST /api/me/password/change)。
//   400 wrong_password・no_password。成功でセッションの Cookie が出し直される
// 誤りは normalizeHttpError を通した HttpError(本文の code は signupErrorOf で読む)

"use client";

import axios from "axios";

import { normalizeHttpError } from "@/lib/errors";

export type RequestEmailChangeInput = {
  email: string;
  /** 切り替えの後に移るサイト内のパス(リンクの値が運ぶ。省略 = /mypage/account) */
  destination?: string | null;
};

export type ContinueEmailChangeResult = {
  /** 切り替えの後に移るサイト内のパス */
  next: string;
  /** 切り替えた新しいメールアドレス */
  email: string;
};

export type ChangeOwnPasswordInput = {
  newPassword: string;
} & ({ currentPassword: string; currentIdToken?: never } | { currentIdToken: string; currentPassword?: never });

export async function requestEmailChange({ email, destination }: RequestEmailChangeInput): Promise<void> {
  try {
    await axios.post("/api/me/email/change", destination ? { email, destination } : { email });
  } catch (error) {
    throw normalizeHttpError(error, "確認のメールの送信に失敗しました");
  }
}

export async function continueEmailChangeLink(token: string): Promise<ContinueEmailChangeResult> {
  try {
    const { data } = await axios.post<ContinueEmailChangeResult>("/api/auth/links/email-change", { token });
    return data;
  } catch (error) {
    throw normalizeHttpError(error, "メールアドレスを変更できませんでした");
  }
}

export async function setOwnPassword(password: string): Promise<void> {
  try {
    await axios.post("/api/me/password/set", { password });
  } catch (error) {
    throw normalizeHttpError(error, "パスワードの設定に失敗しました");
  }
}

export async function changeOwnPassword(input: ChangeOwnPasswordInput): Promise<void> {
  try {
    await axios.post("/api/me/password/change", input);
  } catch (error) {
    throw normalizeHttpError(error, "パスワードの変更に失敗しました");
  }
}
