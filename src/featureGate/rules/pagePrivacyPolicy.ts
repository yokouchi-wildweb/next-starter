// src/featureGate/rules/pagePrivacyPolicy.ts
// upstream の画面のスイッチ: プライバシーポリシー

import type { FeatureGateRule } from "@/featureGate";

export const rule: FeatureGateRule = {
  label: "プライバシーポリシー",
  pathPatterns: ["=/privacy-policy"],
  defaultEnabled: true,
};
