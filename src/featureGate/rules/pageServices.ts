// src/featureGate/rules/pageServices.ts
// upstream の画面のスイッチ: サービス紹介

import type { FeatureGateRule } from "@/featureGate";

export const rule: FeatureGateRule = {
  label: "サービス紹介",
  pathPatterns: ["=/services"],
  defaultEnabled: false,
};
