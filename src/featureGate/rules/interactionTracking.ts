// src/featureGate/rules/interactionTracking.ts
// 利用者の行動の記録(表示・クリックなどの取り込みと管理の集計)。汎用 API /api/interactionEvent は domains から導く
// 入切の既定は開(defaultEnabled: true)。fork が閉じる値は src/config/featureGate/switches.config.ts(D35)

import type { FeatureGateRule } from "@/featureGate";

export const rule: FeatureGateRule = {
  label: "行動計測",
  pathPatterns: [
    "/api/interactions",
    "/api/admin/interactions",
  ],
  domains: [
    "core/interactionTracking",
  ],
  defaultEnabled: false,
};
