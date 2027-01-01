"use client";

import useSWR from "swr";
import { type SWRConfiguration } from "swr";
import type { HttpError } from "@/lib/errors";

/** suspense の時に入れる仮の空の一覧。呼び手の fallbackData や本物の 0 件と、同じ配列かどうかで見分ける(外へは出さない) */
const SUSPENSE_FALLBACK: never[] = [];

/**
 * ドメインの一覧を取得するためのフック
 */
export function useDomainList<T>(
  key: string,
  fetcher: () => Promise<T[]>,
  config?: SWRConfiguration<T[], HttpError>,
) {
  const finalConfig = config?.suspense
    ? { fallbackData: SUSPENSE_FALLBACK, ...config }
    : config;

  const { data, error, isLoading, mutate } = useSWR<T[], HttpError>(key, fetcher, finalConfig);

  const isLoaded = data !== undefined && data !== SUSPENSE_FALLBACK;

  return {
    data: isLoaded ? data : [],
    /** 今の条件で一度でも結果を受け取ったか。0 件・合計はこれが true の時だけ出す(README「未取得と 0 件の見分け」) */
    isLoaded,
    isLoading,
    error,
    mutate,
  };
}
