// src/featureGate/rules/userLineProfile.ts
// LINE の連携(連携・連携の解除)。連携の表が無いと連携が成り立たないので住所も一緒に閉じる。
// LINE の webhook(/api/webhook/line)は auth の汎用の受け口 /api/webhook/[provider](常設)で、ここでは閉じない(閉じたドメインの処理の項目は gate.plugs が外す)
// 汎用 API /api/userLineProfile は domains から導く。入切の既定は開(defaultEnabled: true)。fork が閉じる値は src/config/featureGate/switches.config.ts(D35)

import type { FeatureGateRule } from "@/featureGate";

export const rule: FeatureGateRule = {
  pathPatterns: [
    "/api/auth/line",
  ],
  domains: [
    "core/userLineProfile",
  ],
  defaultEnabled: false,
};
