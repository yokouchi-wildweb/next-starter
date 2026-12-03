// src/domains/core/auth/services/server/connections/index.ts
// 外部の提供元のつながりの入口(server、auth.connectionFlows)。提供元の項目の一覧・読み手は呼び手(route・wiring)が
// connectionProviderRegistry から渡す(ドメインは wiring を読まない)。
// - 組の一覧: connectionCatalogOf(提供元 × 用途、設定 connections)
// - 流れ: startConnection / completeConnection(route GET /api/auth/connections/[provider]/start・callback だけが呼ぶ)
// - 用途を外す: removeConnectionUse(ルートは 02-7 の画面と一緒に)
// - 提供元の出来事: receiveConnectionEvents(route POST /api/webhook/[provider])・runConnectionEventReplay(cron connection-events-replay)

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
export { startConnection, type StartConnectionParams } from "./flow/start";
export { completeConnection, type CompleteConnectionParams, type CompleteConnectionResult } from "./flow/complete";
export {
  CONNECTION_ERROR_CODES,
  LOGIN_ERROR_CODES,
  LOGIN_ERROR_PATH,
  REACTIVATE_PATH,
  type ConnectionErrorCode,
  type LoginErrorCode,
} from "./flow/errors";
export { CONNECTION_FLOW_MAX_AGE_SECONDS } from "./flow/flowState";
export { removeConnectionUse, LAST_LOGIN_MESSAGE, type RemoveConnectionUseInput } from "./removeUse";
export {
  receiveConnectionEvents,
  runConnectionEventReplay,
  type ConnectionEventReplayResult,
  type ReceiveConnectionEventsResult,
} from "./events";
