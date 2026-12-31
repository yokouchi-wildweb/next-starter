// src/domains/core/auth/services/client/localLogin.ts

"use client";

import axios from "axios";

import type { SessionUser } from "@/domains/core/auth/entities/session";
import { normalizeHttpError } from "@/lib/errors";

const ENDPOINT = "/api/auth/local/login";

export type LocalLoginPayload = {
  email: string;
  password: string;
};

export type LocalLoginResponse = {
  user: SessionUser;
  /** 自前の身元の subject(口 auth のアカウントの id) */
  accountId: string;
  session: {
    expiresAt: string;
  };
  requiresReactivation: boolean;
  /** Firebase のサーバー側が未設定なら null(サーバーの LocalLoginResult と同じ) */
  firebaseCustomToken: string | null;
};

export async function localLogin(payload: LocalLoginPayload): Promise<LocalLoginResponse> {
  try {
    const response = await axios.post<LocalLoginResponse>(ENDPOINT, payload);

    return response.data;
  } catch (error) {
    throw normalizeHttpError(error, "ログインに失敗しました");
  }
}
