// src/featureGate/rules/userXProfile.ts
// X の API の用途(本人の代わりに X の API を呼ぶ)。開くのはドメイン userXProfile = 用途 api の項目(つなぐ道に用途 api を出す)と
// X のクライアントのサービス(getValidClient など)。住所は無い(つなぐ道は auth の /api/auth/connections/x/*、外すのは /api/me/connections)。
// 古い表 user_x_profiles は 02-10 で消えるまで宣言だけ。入切の既定は閉。fork が開ける値は src/config/featureGate/switches.config.ts(D35)

import type { FeatureGateRule } from "@/featureGate";

export const rule: FeatureGateRule = {
  pathPatterns: [],
  domains: [
    "core/userXProfile",
  ],
  defaultEnabled: false,
};
