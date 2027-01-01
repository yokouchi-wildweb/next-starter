"use client";

// src/domains/core/messaging/hooks/useMessageTemplateVersions.ts
//
// 管理: テンプレートの公開した版の一覧(新しい順、SWR)。版は中身ごと返るので 1 版の表示もこの一覧から引く。
// isLoaded = 一度でも結果を受け取ったか(空と未取得の見分け。id が無ければ false)

import useSWR from "swr";

import { listMessageTemplateVersions, type AdminTemplateVersion } from "../services/client/templateClient";
import { messageTemplateVersionsKey } from "./messagingKeys";

export function useMessageTemplateVersions(id: string | null | undefined) {
  const { data, error, isLoading, mutate } = useSWR<AdminTemplateVersion[]>(id ? messageTemplateVersionsKey(id) : null, () =>
    listMessageTemplateVersions(id!),
  );
  return { versions: data ?? [], isLoaded: data !== undefined, error, isLoading, revalidate: () => mutate() };
}
