// src/featureGate/rules/pageTradelaw.ts
// upstream の画面のスイッチ: 特商法表記

import type { FeatureGateRule } from "@/featureGate";

export const rule: FeatureGateRule = {
  label: "特定商取引法に基づく表記",
  pathPatterns: ["=/tradelaw"],
  defaultEnabled: true,
};
