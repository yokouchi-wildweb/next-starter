"use client";

import useSWR from "swr";
import type { CountResult } from "../types";
import type { HttpError } from "@/lib/errors";

/**
 * 件数取得用の汎用フック
 */
export function useCountDomain<P extends Record<string, unknown>>(
  key: string,
  countFn: (params: P) => Promise<CountResult>,
  params: P,
) {
  const { data, error, isLoading, mutate } = useSWR<CountResult, HttpError>([key, params], () => {
    return countFn(params);
  });

  return {
    total: data?.total ?? 0,
    /** 今の条件で一度でも結果を受け取ったか。0 件・合計はこれが true の時だけ出す(README「未取得と 0 件の見分け」) */
    isLoaded: data !== undefined,
    isLoading,
    error,
    mutate,
  };
}
