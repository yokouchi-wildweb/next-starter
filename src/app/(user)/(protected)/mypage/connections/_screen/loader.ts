// src/app/(user)/(protected)/mypage/connections/_screen/loader.ts
// /mypage/connections(つないでいる外部のアカウント)の loader。上流所有。下流は編集せず、既定 Screen も差し替え Screen もこれを呼ぶ。
// 規則と差し替え手順: src/lib/screens/README.md §4
//
// 仕様: 範囲 (user)/(protected) の createLoader(access authenticated。未ログインは /login)。門番の規則 mypageConnections が住所を持つ。
// - initialConnections: 本人の一覧(auth の accountConnectionsOf(registry).listConnections、初回の描画。後は hook が読み直す)
// - addable: 使える組(connectionCatalogOf(registry.list()))のうち、本人がまだ持たない提供元 × 用途(login もほかの用途も同じ)。
//   href = 開始の route /api/auth/connections/<提供元>/start?use=<用途>&redirect_after=/mypage/connections(足す = セッションのある開始)
// - useLabels: 用途の名前 → 用途の項目の label(無い用途は名前のまま)
// - connectionError: 戻りの ?connection_error= を CONNECTION_ERROR_CODES で検めた物(知らない値は落とす)

import "server-only";

import type { AddableConnection } from "@/domains/core/auth/components/Connections";
import type { AccountConnection } from "@/domains/core/auth/services/server/account";
import { accountConnectionsOf } from "@/domains/core/auth/services/server/account";
import { CONNECTION_ERROR_CODES, connectionCatalogOf, type ConnectionErrorCode } from "@/domains/core/auth/services/server/connections";
import type { ScreenProps } from "@/lib/screens";
import { connectionProviderRegistry } from "@/wiring/authBackend";
import { createLoader } from "@/app/(user)/(protected)/guard";

/** この画面のパス(足した後の戻り先) */
const SELF_PATH = "/mypage/connections";

export type MyPageConnectionsScreenSearchParams = {
  /** 足すのに失敗した時のコード(未解釈) */
  connection_error?: string | string[];
};

export type MyPageConnectionsScreenData = {
  initialConnections: AccountConnection[];
  addable: AddableConnection[];
  useLabels: Record<string, string>;
  connectionError: ConnectionErrorCode | null;
};

const toConnectionError = (value: string | undefined): ConnectionErrorCode | null =>
  (CONNECTION_ERROR_CODES as readonly string[]).includes(value ?? "") ? (value as ConnectionErrorCode) : null;

const startHref = (provider: string, use: string) =>
  `/api/auth/connections/${encodeURIComponent(provider)}/start?${new URLSearchParams({ use, redirect_after: SELF_PATH }).toString()}`;

export const loadMyPageConnectionsScreen = createLoader({
  access: "authenticated",
  key: async (props: ScreenProps<Record<string, never>, MyPageConnectionsScreenSearchParams>): Promise<[string | undefined]> => {
    const { connection_error } = await props.searchParams;
    return [typeof connection_error === "string" ? connection_error : undefined];
  },
  load: async ({ getUser }, rawConnectionError): Promise<MyPageConnectionsScreenData> => {
    const user = await getUser();
    const connections = user ? await accountConnectionsOf(connectionProviderRegistry).listConnections(user.userId) : [];
    const catalog = connectionCatalogOf(connectionProviderRegistry.list());
    const held = new Set(connections.flatMap((connection) => connection.uses.map((use) => `${connection.provider}:${use.name}`)));
    const useLabels: Record<string, string> = {};
    for (const pair of catalog.pairs) useLabels[pair.use] = pair.useItem.label ?? pair.use;
    const addable: AddableConnection[] = [];
    for (const pair of catalog.pairs) {
      if (held.has(`${pair.provider}:${pair.use}`)) continue;
      const provider = connectionProviderRegistry.find(pair.provider);
      if (!provider) continue;
      addable.push({
        provider: pair.provider,
        providerLabel: provider.label,
        use: pair.use,
        useLabel: useLabels[pair.use] ?? pair.use,
        href: startHref(pair.provider, pair.use),
        inAppBrowserUsable: provider.inAppBrowserUsable,
      });
    }
    return { initialConnections: connections, addable, useLabels, connectionError: toConnectionError(rawConnectionError) };
  },
});
