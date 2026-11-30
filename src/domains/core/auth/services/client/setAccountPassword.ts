// src/domains/core/auth/services/client/setAccountPassword.ts

"use client";

import axios from "axios";

import { normalizeHttpError } from "@/lib/errors";

export type SetAccountPasswordInput = {
  userId: string;
  password: string;
};

/**
 * 管理者が利用者のパスワードを設定する(POST /api/admin/user/[userId]/password。保存先の振り分けとセッション失効はサーバーの setAccountPassword)
 */
export async function setAccountPassword({ userId, password }: SetAccountPasswordInput): Promise<void> {
  try {
    await axios.post(`/api/admin/user/${encodeURIComponent(userId)}/password`, { password });
  } catch (error) {
    throw normalizeHttpError(error, "パスワードの更新に失敗しました");
  }
}
