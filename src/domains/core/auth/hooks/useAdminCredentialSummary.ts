// src/domains/core/auth/hooks/useAdminCredentialSummary.ts

"use client";

import { useDomain } from "@/lib/crud";

import {
  fetchAdminCredentialSummary,
  type AdminCredentialSummary,
} from "../services/client/adminCredentialSummary";

/**
 * 管理者が見る利用者の資格の要約(パスワードを持つか・使える方法・自前の資格のロックの状態)を読むフック
 * 画面は資格の置き場で分けずにこれで欄を出し分ける。userId が無い間は取りに行かない
 */
export const useAdminCredentialSummary = (userId: string | null | undefined) =>
  useDomain<AdminCredentialSummary>(
    userId ? `auth/admin-credentials/${userId}` : null,
    () => fetchAdminCredentialSummary(userId as string),
  );
