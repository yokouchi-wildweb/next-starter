// src/featureGate/rules/signup.ts
// サインアップ(画面と登録系 API。閉じている間は /signup-closed へ)

import type { FeatureGateRule } from "@/featureGate";

export const rule: FeatureGateRule = {
  label: "会員登録",
  pathPatterns: [
    "/signup",
    "/api/auth/links/signup",
    "/api/auth/links/continue",
    "/api/auth/signup",
  ],
  defaultEnabled: true,
  redirectTo: "/signup-closed",
};
