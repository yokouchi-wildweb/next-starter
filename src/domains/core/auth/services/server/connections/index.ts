// src/domains/core/auth/services/server/connections/index.ts
// 外部の提供元のつながりの入口(server)。提供元の項目の一覧は呼び手(route・wiring)が connectionProviderRegistry から渡す(ドメインは wiring を読まない)

import { gate } from "@/featureGate";
import type { ConnectionProvider } from "@/lib/authBackend/points";

import { authConfig } from "../../../config";
import { connectionUses } from "../../../extensions/connectionUses";
import { buildConnectionCatalog, type ConnectionCatalog } from "./catalog";

/** 渡した提供元(鍵の揃った物、registry.list())と、門番で開いた用途の項目と設定 connections から、使える組の一覧 */
export function connectionCatalogOf(providers: readonly ConnectionProvider[]): ConnectionCatalog {
  return buildConnectionCatalog({
    providers,
    uses: gate.plugs(connectionUses).map((entry) => entry.plug),
    connections: authConfig.connections,
  });
}

export { buildConnectionCatalog, ConnectionCatalogError, type ConnectionCatalog, type ConnectionPair } from "./catalog";
