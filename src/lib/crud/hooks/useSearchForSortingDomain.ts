"use client";

import useSWR from "swr";
import type { SearchParams, PaginatedResult } from "../types";
import type { HttpError } from "@/lib/errors";

/**
 * ソート画面用検索フック
 * sort_order が NULL のレコードを自動初期化する
 */
export function useSearchForSortingDomain<T>(
  key: string | null,
  searchForSortingFn: (params: SearchParams) => Promise<PaginatedResult<T>>,
  params: SearchParams,
) {
  const { data, error, isLoading, mutate } = useSWR<PaginatedResult<T>, HttpError>(
    key ? [key, params] : null,
    () => searchForSortingFn(params),
  );

  return {
    data: data?.results ?? [],
    total: data?.total ?? 0,
    /** 今の条件で一度でも結果を受け取ったか。0 件・合計はこれが true の時だけ出す(README「未取得と 0 件の見分け」) */
    isLoaded: data !== undefined,
    error,
    isLoading,
    mutate,
  };
}
