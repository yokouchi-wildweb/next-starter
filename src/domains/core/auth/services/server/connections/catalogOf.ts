// src/domains/core/auth/services/server/connections/catalogOf.ts
//
// 使える組の一覧の読み手 connectionCatalogOf(提供元 × 用途、設定 connections)。
// 入口 ./index.ts は流れ(./flow/start・complete)を再公開し、流れはこの読み手を使うので、読み手は入口でなくこの葉のファイルに置く(値の import の輪を作らない)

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
