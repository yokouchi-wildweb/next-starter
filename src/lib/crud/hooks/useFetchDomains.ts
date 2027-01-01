// src/lib/crud/hooks/useFetchDomains.ts

"use client";

import useSWR from "swr";

import type { DomainInfoWithCount } from "@/lib/domain";

import { domainClient } from "../client/domainClient";

const DOMAINS_KEY = "admin/domains";

/**
 * ドメイン一覧を取得するフック(管理画面の全件削除の一覧)
 */
export function useFetchDomains() {
  const { data, error, isLoading, mutate } = useSWR<DomainInfoWithCount[]>(
    DOMAINS_KEY,
    () => domainClient.fetchDomains(),
    {
      revalidateOnFocus: false,
    }
  );

  return {
    domains: data ?? [],
    /** 今の条件で一度でも結果を受け取ったか。0 件・合計はこれが true の時だけ出す(README「未取得と 0 件の見分け」) */
    isLoaded: data !== undefined,
    isLoading,
    error: error as Error | undefined,
    refetch: mutate,
  };
}
