// src/domains/core/messaging/plugs/analyticsRollupMetrics/messagingSent.ts
// 連絡の日まとめ messaging.sent(dims channel / messageKey / category)。中身: services/server/messagingAnalytics/rollup.ts

import { gate } from "@/featureGate";
import { messagingRollupMetric } from "@/domains/core/analytics/services/server/messagingAnalytics/rollupMetric";

export const metric = messagingRollupMetric("sent", {
  // 集計の口と同じ門
  enabled: () => gate.enabled("messagingAnalytics"),
});
