// src/domains/core/messaging/plugs/analyticsRollupMetrics/messagingComplained.ts
// 連絡の日まとめ messaging.complained(dims channel / messageKey / category)。中身: services/server/messagingAnalytics/rollup.ts

import { gate } from "@/featureGate";
import { messagingRollupMetric } from "@/domains/core/analytics/services/server/messagingAnalytics/rollupMetric";

export const metric = messagingRollupMetric("complained", {
  // 集計の口と同じ門
  enabled: () => gate.enabled("messagingAnalytics"),
});
