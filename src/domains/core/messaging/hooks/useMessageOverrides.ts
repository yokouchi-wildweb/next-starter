"use client";

// src/domains/core/messaging/hooks/useMessageOverrides.ts
//
// 管理: 編集できる連絡の一覧(SWR。adminEditable を宣言した定義だけなので全部を 1 回で取る)。
// isLoaded = 一度でも結果を受け取ったか(空と未取得の見分け)

import useSWR from "swr";

import { listMessageOverrides, type AdminOverrideMessageSummary } from "../services/client/overrideClient";
import { MESSAGE_OVERRIDES_KEY } from "./messagingKeys";

export function useMessageOverrides() {
  const { data, error, isLoading, mutate } = useSWR<AdminOverrideMessageSummary[]>(MESSAGE_OVERRIDES_KEY, () =>
    listMessageOverrides(),
  );
  return { items: data ?? [], isLoaded: data !== undefined, error, isLoading, revalidate: () => mutate() };
}
