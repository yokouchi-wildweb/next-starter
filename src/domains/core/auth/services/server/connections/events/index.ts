// src/domains/core/auth/services/server/connections/events/index.ts
// 提供元の出来事の汎用の受け口(auth.connectionEvents、D54 (6) D61 (4))。README: ../../../../README.md「提供元の出来事」
// - receiveConnectionEvents: route POST /api/webhook/[provider] の本体(署名 → 記録 → 厳しい段は記録だけ / ほかは処理)
// - runConnectionEventReplay: cron connection-events-replay の本体(未処理の記録を後で流し直す)
// - dispatchConnectionEventReceipt: 記録 1 行を項目へ(1 行 = 1 つの取引)

export { receiveConnectionEvents, type ReceiveConnectionEventsInput, type ReceiveConnectionEventsResult } from "./receive";
export { runConnectionEventReplay, REPLAY_MIN_AGE_MS, type ConnectionEventReplayResult } from "./replay";
export { connectionEventHandlersFor, dispatchConnectionEventReceipt, type DispatchOutcome } from "./dispatch";
