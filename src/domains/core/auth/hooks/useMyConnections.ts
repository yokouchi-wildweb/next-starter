// src/domains/core/auth/hooks/useMyConnections.ts
//
// 本人の連携サービス(連携している外部アカウント)の公開 hook(auth.account、D59 D54 (5))。一覧(GET /api/me/connections、SWR)と、提供元 × 用途を外す
// (DELETE /api/me/connections/[provider]/[use])を持つ。初回は loader の initialConnections を fallbackData で描く(data_seam)。
// 外した後は一覧を読み直す。最後のログインの方法(409)・無い(404)は removeError(文)。押している組は removing。
// 足すのは画面の移る開始の route(リンク)なので hook は持たない。既定の部品 Connections はこれを呼んで描くだけ

"use client";

import { useCallback, useState } from "react";
import useSWR, { useSWRConfig } from "swr";

import { authConfig } from "@/domains/core/auth/config";
import { fetchMyConnections, removeMyConnectionUse, type AccountConnection } from "@/domains/core/auth/services/client/connections";
import { err, isHttpError } from "@/lib/errors";

import { MY_CONNECTIONS_KEY } from "./keys";

export type UseMyConnectionsParams = {
  /** loader が読んだ一覧(初回の描画に使う) */
  initialConnections?: AccountConnection[];
};

/** 外す途中の組 */
export type RemovingPair = { provider: string; use: string };


export function useMyConnections({ initialConnections }: UseMyConnectionsParams = {}) {
  const { cache } = useSWRConfig();
  const hasCachedData = cache.get(MY_CONNECTIONS_KEY)?.data !== undefined;
  const { data, isLoading, error, mutate } = useSWR<AccountConnection[]>(MY_CONNECTIONS_KEY, fetchMyConnections, {
    fallbackData: initialConnections,
    revalidateOnMount: initialConnections === undefined || hasCachedData,
  });
  const [removing, setRemoving] = useState<RemovingPair | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const remove = useCallback(
    async (provider: string, use: string) => {
      if (removing) return;
      setRemoving({ provider, use });
      setRemoveError(null);
      try {
        await removeMyConnectionUse(provider, use);
      } catch (failure) {
        const status = isHttpError(failure) ? failure.status : null;
        const { texts } = authConfig.connectionsDisplay;
        setRemoveError(status === 409 ? texts.removeLastLogin : status === 404 ? texts.removeNotFound : err(failure, texts.removeFailed));
      } finally {
        await mutate();
        setRemoving(null);
      }
    },
    [removing, mutate],
  );

  return {
    connections: data ?? [],
    isLoading,
    error,
    remove,
    removing,
    removeError,
  } as const;
}
