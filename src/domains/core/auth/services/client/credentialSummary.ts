// src/domains/core/auth/services/client/credentialSummary.ts
// 本人の資格の要約(GET /api/me/credentials)。画面は providerType で分けずにこれを読む(読み手 useCredentialSummary)

"use client";

import axios from "axios";

import type { CredentialSummary, PasswordHolderKind } from "@/domains/core/auth/services/server/credentialSummary";
import { normalizeHttpError } from "@/lib/errors";

export type { CredentialSummary, PasswordHolderKind };

const ENDPOINT = "/api/me/credentials";

export async function fetchCredentialSummary(): Promise<CredentialSummary> {
  try {
    const response = await axios.get<CredentialSummary>(ENDPOINT);
    return response.data;
  } catch (error) {
    throw normalizeHttpError(error, "資格の情報を取得できませんでした");
  }
}
