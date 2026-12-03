// src/domains/auth/services/client/firebaseSession.ts

"use client";

import axios from "axios";

import type { LoginAnnouncement } from "@/domains/core/auth/constants/loginAnnouncement";
import type { SessionUser } from "@/domains/core/auth/entities/session";
import { normalizeHttpError } from "@/lib/errors";

const ENDPOINT = "/api/auth/firebase/login";

/** 送るのは ID トークンだけ(身元はサーバーが照合したトークンから決める。古い providerType・providerUid は送らない、D105) */
export type FirebaseSessionPayload = {
  idToken: string;
  /** ログインの後(読み直しの後)に出す知らせ。省略 = 出さない */
  announce?: LoginAnnouncement;
};

export type FirebaseSessionResponse = {
  user: SessionUser;
  session: {
    expiresAt: string;
  };
  requiresReactivation: boolean;
};

export async function createFirebaseSession(
  payload: FirebaseSessionPayload,
): Promise<FirebaseSessionResponse> {
  try {
    const response = await axios.post<FirebaseSessionResponse>(ENDPOINT, payload);

    return response.data;
  } catch (error) {
    throw normalizeHttpError(error, "セッションの作成に失敗しました");
  }
}
