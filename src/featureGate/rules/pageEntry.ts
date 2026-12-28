// src/featureGate/rules/pageEntry.ts
// upstream の画面のスイッチ: 特設ページ

import type { FeatureGateRule } from "@/featureGate";

export const rule: FeatureGateRule = {
  label: "特設ページ",
  pathPatterns: ["=/entry"],
  defaultEnabled: false,
};
