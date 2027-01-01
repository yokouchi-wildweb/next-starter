// src/domains/core/auth/hooks/useMyConnections.ts
//
// 本人の連携サービスの公開 hook(auth.account、D146 D147 D151 (3) D59)。つながりは提供元ごとに 1 つ: 一覧(GET /api/me/connections、SWR。開いた提供元を 1 行ずつ)・
// つなぐ URL(connectHref: 開始の route、開いた用途の足りない分だけを頼む)・解く(disconnect: DELETE /api/me/connections/[provider]、用途の許可を全部外す)を持つ。
// 行 = { provider, label, connected, displayName?, soleLogin, stops: [{ use, label }], missing, inAppBrowserUsable }(services/client/connections.ts)。
// 初回は loader の initialConnections を fallbackData で描く(data_seam)。解いた後は一覧を読み直す。最後のログインの方法(409)・無い(404)は disconnectError(文)。
// 押している提供元は disconnecting。文言は authConfig.connectionsDisplay.texts

"use client";

import { useCallback, useState } from "react";
import useSWR, { useSWRConfig } from "swr";

import { authConfig } from "@/domains/core/auth/config";
import { connectionStartUrl } from "@/domains/core/auth/services/client/connectionStartUrl";
import { disconnectMyConnection, fetchMyConnections, type AccountConnection } from "@/domains/core/auth/services/client/connections";
import { err, isHttpError } from "@/lib/errors";

import { MY_CONNECTIONS_KEY } from "./keys";

export type UseMyConnectionsParams = {
  /** loader が読んだ一覧(初回の描画に使う) */
  initialConnections?: AccountConnection[];
  /** つないだ後に戻るサイト内のパス(connectHref の既定。省略 = 戻り先を載せない) */
  redirectAfter?: string;
};

export function useMyConnections({ initialConnections, redirectAfter }: UseMyConnectionsParams = {}) {
  const { cache } = useSWRConfig();
  const hasCachedData = cache.get(MY_CONNECTIONS_KEY)?.data !== undefined;
  const { data, isLoading, error, mutate } = useSWR<AccountConnection[]>(MY_CONNECTIONS_KEY, fetchMyConnections, {
    fallbackData: initialConnections,
    revalidateOnMount: initialConnections === undefined || hasCachedData,
  });
  const [disconnecting, setDisconnecting] = useState<string | null>(null);
  const [disconnectError, setDisconnectError] = useState<string | null>(null);

  /** つなぐ(足りない用途を足す)開始の URL。画面はこのリンクへ移る */
  const connectHref = useCallback(
    (provider: string, after: string | undefined = redirectAfter) => connectionStartUrl(provider, { redirectAfter: after }),
    [redirectAfter],
  );

  /** 提供元のつながりを解く(用途の許可を全部外す) */
  const disconnect = useCallback(
    async (provider: string) => {
      if (disconnecting) return;
      setDisconnecting(provider);
      setDisconnectError(null);
      try {
        await disconnectMyConnection(provider);
      } catch (failure) {
        const status = isHttpError(failure) ? failure.status : null;
        const { texts } = authConfig.connectionsDisplay;
        setDisconnectError(status === 409 ? texts.removeLastLogin : status === 404 ? texts.removeNotFound : err(failure, texts.removeFailed));
      } finally {
        await mutate();
        setDisconnecting(null);
      }
    },
    [disconnecting, mutate],
  );

  return {
    connections: data ?? [],
    /** 一度でも一覧を受け取ったか(initialConnections があれば初めから true) */
    isLoaded: data !== undefined,
    isLoading,
    error,
    connectHref,
    disconnect,
    disconnecting,
    disconnectError,
  } as const;
}
