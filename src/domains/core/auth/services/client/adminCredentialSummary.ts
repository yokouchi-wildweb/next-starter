// src/domains/core/auth/services/client/adminCredentialSummary.ts

"use client";

import axios from "axios";

import { normalizeHttpError } from "@/lib/errors";
import type { AdminCredentialSummary, CredentialLockState } from "../server/credentialSummary";

export type { AdminCredentialSummary, CredentialLockState };

/**
 * 管理者が見る利用者の資格の要約とロックの状態(GET /api/admin/user/[userId]/credentials。読み替えはサーバーの getAdminCredentialSummary)
 */
export async function fetchAdminCredentialSummary(userId: string): Promise<AdminCredentialSummary> {
  try {
    const response = await axios.get<AdminCredentialSummary>(
      `/api/admin/user/${encodeURIComponent(userId)}/credentials`,
    );
    return response.data;
  } catch (error) {
    throw normalizeHttpError(error, "認証情報の取得に失敗しました");
  }
}
