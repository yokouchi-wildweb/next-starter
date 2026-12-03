// src/domains/core/auth/services/server/connections/events/index.ts
// 提供元の出来事の汎用の受け口(auth.connectionEvents、D54 (6) D61 (4))。README: ../../../../README.md「提供元の出来事」
// - receiveConnectionEvents: route POST /api/webhook/[provider] の本体(署名 → 記録 → 厳しい段は記録だけ / ほかは処理)
// - processConnectionEvent: 押さえた記録 1 行を項目へ(受け口と、後で流す providerEvent の項目 plugs/providerEventProcessors/connectionEvents.ts が呼ぶ)
// - 記録の provider = "connection:<提供元の項目の名前>"(CONNECTION_RECEIPT_PREFIX)

export { receiveConnectionEvents, type ReceiveConnectionEventsInput, type ReceiveConnectionEventsResult } from "./receive";
export {
  CONNECTION_RECEIPT_PREFIX,
  connectionEventHandlersFor,
  connectionReceiptProvider,
  dispatchConnectionEventReceipt,
  processConnectionEvent,
} from "./dispatch";
