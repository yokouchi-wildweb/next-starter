// src/featureGate/rules/coupon.ts
// マーケティング > クーポン(紹介の報酬 couponAttributionReward は自分の機能、rules/couponAttributionReward.ts)

import type { FeatureGateRule } from "@/featureGate";

export const rule: FeatureGateRule = {
  label: "クーポン",
  pathPatterns: [
    "/admin/coupons",
    "/api/me/coupon-issuer",
    "/api/admin/coupon-issuer-grants",
  ],
  domains: [
    "core/coupon",
    "core/couponHistory",
    "core/couponIssuerGrant",
  ],
  defaultEnabled: false,
};
