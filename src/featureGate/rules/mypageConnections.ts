// src/featureGate/rules/mypageConnections.ts
// マイページ × 連携サービス: 外部アカウントの連携の一覧・連携する・解除する・ログインして連携するの画面(親 pageMypage の小さな機能)。
// 画面の下の API(/api/me/connections、/api/auth/connections)は auth(常設)のまま開いている。enabled は書かない(既定は開、親が開のとき開)

import type { FeatureGateRule } from "@/featureGate";

export const rule: FeatureGateRule = {
  label: "マイページ: 外部アカウント連携",
  dependsOn: ["pageMypage"],
  pathPatterns: [
    "/mypage/connections",
  ],
  defaultEnabled: true,
};
