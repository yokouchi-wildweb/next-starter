// src/domains/core/auth/hooks/useCredentialSummary.ts
// 本人の資格の要約(パスワードを持つか・使える方法・マイページでパスワードを変えられるか)を読む公開 hook。
// 画面は providerType で分けずにこれを読む。サーバーで描く画面は loader で getCredentialSummary を読んで渡す(例 /mypage/account)

"use client";

import useSWR, { type SWRConfiguration } from "swr";

import { fetchCredentialSummary, type CredentialSummary } from "@/domains/core/auth/services/client/credentialSummary";

import { CREDENTIAL_SUMMARY_KEY } from "./keys";

export type UseCredentialSummaryReturn = {
  /** 資格の要約(読み込み中・失敗は undefined) */
  summary: CredentialSummary | undefined;
  isLoading: boolean;
  error: unknown;
};

export function useCredentialSummary(config?: SWRConfiguration<CredentialSummary>): UseCredentialSummaryReturn {
  const { data, isLoading, error } = useSWR<CredentialSummary>(CREDENTIAL_SUMMARY_KEY, fetchCredentialSummary, config);
  return { summary: data, isLoading, error };
}
