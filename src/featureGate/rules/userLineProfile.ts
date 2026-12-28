// src/featureGate/rules/userLineProfile.ts
// LINE のプロフィール(古い表 user_line_profiles の宣言だけ)。計画書 03 で表とドメインが消えるまで(D121)、表の宣言を開けておく規則(住所は無い)。
// LINE とのつながり(ログイン・通知)は auth のつなぐ道(/api/auth/connections/line/*)、通知の宛先は messaging の用途 notify、
// webhook は auth の常設の受け口 /api/webhook/[provider]。入切の既定は閉。fork のスイッチの名前はこの規則が消えるまで残る(D35)

import type { FeatureGateRule } from "@/featureGate";

export const rule: FeatureGateRule = {
  label: "LINE プロフィール連携",
  pathPatterns: [],
  domains: [
    "core/userLineProfile",
  ],
  defaultEnabled: false,
};
