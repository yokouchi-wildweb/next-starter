"use client";

// src/domains/core/couponIssuerGrant/hooks/useCouponIssuerGrantAdmin.ts
//
// 管理画面用フック。一覧は page / sort / status をキーに SWR キャッシュする。
// isLoaded = 一度でも結果を受け取ったか(空と未取得の見分け)。keepPreviousData の間は前の結果を出すので true のまま。
// 利用履歴・報酬履歴で前の結果を残すのは、同じ発行者のページを移る間だけ: 結果に読んだ時の grantId を付け、今の grantId と違えば
// 未取得として扱う(発行者を切り替えた時に、別の人の履歴と合計を出さない)

import useSWR from "swr";

import {
  fetchGrantListWithStats,
  fetchGrantStats,
  fetchIssuerRewardHistory,
  fetchIssuerUsageHistory,
  type GrantListWithStatsQuery,
} from "@/domains/core/couponIssuerGrant/services/client/couponIssuerGrantAdminClient";

const KEY = "/api/admin/coupon-issuer-grants";

/** 発行権一覧 + 統計 */
export function useCouponIssuerGrantListWithStats(query: GrantListWithStatsQuery = {}) {
  const { data, error, isLoading, mutate } = useSWR(
    [KEY, JSON.stringify(query)],
    () => fetchGrantListWithStats(query),
    { keepPreviousData: true },
  );
  return {
    items: data?.items ?? [],
    total: data?.total ?? 0,
    grandTotals: data?.grandTotals ?? null,
    period: data?.period ?? null,
    isLoaded: data !== undefined,
    error,
    isLoading,
    mutate: () => mutate(),
  };
}

/** 発行権 1 件の統計（詳細画面ヘッダ） */
export function useCouponIssuerStats(grantId: string | null | undefined) {
  const { data, error, isLoading, mutate } = useSWR(
    grantId ? [KEY, grantId, "stats"] : null,
    () => fetchGrantStats(grantId as string),
  );
  return { stats: data ?? null, error, isLoading, mutate: () => mutate() };
}

/** 読んだ時の grantId を結果に付ける */
const withGrantId = async <T extends object>(grantId: string, result: Promise<T>) => ({ ...(await result), grantId });

/** keepPreviousData で残った結果のうち、今の発行者の物だけを返す */
const ofGrant = <T extends { grantId: string }>(data: T | undefined, grantId: string | null | undefined) =>
  data !== undefined && data.grantId === grantId ? data : undefined;

/** 発行者の利用履歴（ページング） */
export function useCouponIssuerUsageHistory(
  grantId: string | null | undefined,
  params: { page?: number; limit?: number } = {},
) {
  const { data, error, isLoading, mutate } = useSWR(
    grantId ? [KEY, grantId, "usage-history", params.page ?? 1, params.limit ?? 20] : null,
    () => withGrantId(grantId as string, fetchIssuerUsageHistory(grantId as string, params)),
    { keepPreviousData: true },
  );
  const own = ofGrant(data, grantId);
  return { items: own?.items ?? [], total: own?.total ?? 0, isLoaded: own !== undefined, error, isLoading, mutate: () => mutate() };
}

/** 発行者の報酬履歴（ページング） */
export function useCouponIssuerRewardHistory(
  grantId: string | null | undefined,
  params: { page?: number; limit?: number } = {},
) {
  const { data, error, isLoading, mutate } = useSWR(
    grantId ? [KEY, grantId, "reward-history", params.page ?? 1, params.limit ?? 20] : null,
    () => withGrantId(grantId as string, fetchIssuerRewardHistory(grantId as string, params)),
    { keepPreviousData: true },
  );
  const own = ofGrant(data, grantId);
  return { items: own?.items ?? [], total: own?.total ?? 0, isLoaded: own !== undefined, error, isLoading, mutate: () => mutate() };
}
