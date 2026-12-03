// 生成物・編集不可: pnpm generate extensions が src/domains/core/auth/extensionPoints.ts から生成する
// signupConsents: 差す側の <ドメイン>/plugs/signupConsents/<名前>.ts(x) か <名前>/index.ts(x)(lib は <lib>/plugs/…)の export const item(並びは<差す側>/<名前> の順、使う時に gate.plugs で閉じたドメインの項目を外す)

import type { SignupConsentItem } from "@/domains/core/auth/types";

import { item as signupConsents_messaging_marketingConsent } from "@/domains/core/messaging/plugs/signupConsents/marketingConsent";

export const signupConsents: { domain: string | null; name: string; requires: readonly string[]; plug: SignupConsentItem }[] = [
  { domain: "messaging", name: "marketingConsent", requires: [], plug: signupConsents_messaging_marketingConsent },
];
