// src/app/(user)/(protected)/mypage/connections/_screen/loader.ts
// /mypage/connections(連携サービス)の loader。上流所有。下流は編集せず、既定 Screen も差し替え Screen もこれを呼ぶ。
// 規則と差し替え手順: src/lib/screens/README.md §4
//
// 仕様: 範囲 (user)/(protected) の createLoader(access authenticated。未ログインは /login)。門番の規則 mypageConnections が住所を持つ。
// - initialConnections: 本人の一覧(auth の accountConnectionsOf(registry).listConnections: 開いた提供元を 1 行ずつ、初回の描画。後は hook が読み直す)
// - redirectAfter: つないだ後の戻り先(この画面)。つなぐ URL は hook の connectHref(auth の connectionStartUrl)
// - connectionError: 戻りの ?connection_error= を CONNECTION_ERROR_CODES で検めた物(知らない値は落とす)

import "server-only";

import type { AccountConnection } from "@/domains/core/auth/services/server/account";
import { accountConnectionsOf } from "@/domains/core/auth/services/server/account";
import { CONNECTION_ERROR_CODES, type ConnectionErrorCode } from "@/domains/core/auth/services/server/connections";
import type { ScreenProps } from "@/lib/screens";
import { connectionProviderRegistry } from "@/wiring/authBackend";
import { createLoader } from "@/app/(user)/(protected)/guard";

/** この画面のパス(つないだ後の戻り先) */
const SELF_PATH = "/mypage/connections";

export type MyPageConnectionsScreenSearchParams = {
  /** つなぐのに失敗した時のコード(未解釈) */
  connection_error?: string | string[];
};

export type MyPageConnectionsScreenData = {
  initialConnections: AccountConnection[];
  redirectAfter: string;
  connectionError: ConnectionErrorCode | null;
};

const toConnectionError = (value: string | undefined): ConnectionErrorCode | null =>
  (CONNECTION_ERROR_CODES as readonly string[]).includes(value ?? "") ? (value as ConnectionErrorCode) : null;

export const loadMyPageConnectionsScreen = createLoader({
  access: "authenticated",
  key: async (props: ScreenProps<Record<string, never>, MyPageConnectionsScreenSearchParams>): Promise<[string | undefined]> => {
    const { connection_error } = await props.searchParams;
    return [typeof connection_error === "string" ? connection_error : undefined];
  },
  load: async ({ getUser }, rawConnectionError): Promise<MyPageConnectionsScreenData> => {
    const user = await getUser();
    const connections = user ? await accountConnectionsOf(connectionProviderRegistry).listConnections(user.userId) : [];
    return { initialConnections: connections, redirectAfter: SELF_PATH, connectionError: toConnectionError(rawConnectionError) };
  },
});
