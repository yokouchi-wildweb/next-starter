// src/domains/core/auth/services/server/connections/index.ts
// 外部の提供元のつながりの入口(server、auth.connectionFlows)。提供元の項目の一覧・読み手は呼び手(route・wiring)が
// connectionProviderRegistry から渡す(ドメインは wiring を読まない)。
// - 組の一覧: connectionCatalogOf(提供元 × 用途、設定 connections。本体は葉の ./catalogOf.ts: 流れも読むので、この索引に置くと輪になる)
// - 流れ: startConnection / completeConnection(route GET /api/auth/connections/[provider]/start・callback だけが呼ぶ)
// - つながりを解く: removeConnection(提供元の用途の許可を全部外す。ルート DELETE /api/me/connections/[provider]、本人の口は ../account)
// - 公開の読み口(ほかのドメインが読む)はここに無い: 軽い入口 ../connectionReads.ts(./reads.ts。この索引は流れ → user → messaging へ届くので読ませない)
// - 退会の後片付け: withdrawConnections(受け口 userLifecycle の項目が節目 cleanup の取引で呼ぶ)
// - 提供元の出来事: receiveConnectionEvents(route POST /api/webhook/[provider])。後で流すのは providerEvent の cron provider-event-replay

export { connectionCatalogOf } from "./catalogOf";
export { buildConnectionCatalog, ConnectionCatalogError, type ConnectionCatalog, type ConnectionPair } from "./catalog";
export { startConnection, type StartConnectionParams, type StartConnectionResult } from "./flow/start";
export { completeConnection, type CompleteConnectionParams, type CompleteConnectionResult } from "./flow/complete";
export {
  CONNECTION_ERROR_CODES,
  LOGIN_ERROR_CODES,
  LOGIN_ERROR_PATH,
  REACTIVATE_PATH,
  type ConnectionErrorCode,
  type LoginErrorCode,
} from "./flow/errors";
export { CONNECTION_FLOW_INTENTS, CONNECTION_FLOW_MAX_AGE_SECONDS, type ConnectionFlowIntent } from "./flow/flowState";
export { removeConnection, LAST_LOGIN_MESSAGE, type RemoveConnectionInput } from "./removeUse";
export { receiveConnectionEvents, type ReceiveConnectionEventsResult } from "./events";
export { withdrawConnections } from "./withdraw";
