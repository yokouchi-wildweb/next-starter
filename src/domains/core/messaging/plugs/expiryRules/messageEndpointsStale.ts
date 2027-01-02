// src/domains/core/messaging/plugs/expiryRules/messageEndpointsStale.ts
// 増設点 expiryRules の項目: 長く登録し直されない端末の登録(message_endpoints)を消す。個人情報の削除(fork の上書きで止められない。日数は設定で変える)
// 消す行: registered_at < 今 − messagingConfig.retention.endpointDays 日(登録し直すたびに registered_at は今になる)
// 索引は足さない: registered_at は画面を開くたびの登録し直しで替わるので、索引があると毎回書き替わる。1 日 1 回の通し読みで足りる

import type { ExpiryRule } from "@/lib/cron/points";

import { messagingConfig } from "../../config";

export const rule: ExpiryRule = {
  table: "message_endpoints",
  key: "id",
  rule: { kind: "age", column: "registered_at", days: () => messagingConfig.retention.endpointDays },
  pii: true,
};
