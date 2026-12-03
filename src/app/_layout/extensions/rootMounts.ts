// 生成物・編集不可: pnpm generate extensions が src/app/_layout/extensionPoints.ts から生成する
// rootMounts: 差す側の <ドメイン>/plugs/rootMounts/<名前>.ts(x) か <名前>/index.ts(x)(lib は <lib>/plugs/…)の export const mount(並びは<差す側>/<名前> の順、使う時に gate.plugs で閉じたドメインの項目を外す)

import type { RootMount } from "@/app/_layout/points";

import { mount as rootMounts_auth_inAppBrowserBanner } from "@/domains/core/auth/plugs/rootMounts/inAppBrowserBanner";
import { mount as rootMounts_phoneVerification_recaptchaSlot } from "@/domains/core/phoneVerification/plugs/rootMounts/recaptchaSlot";

export const rootMounts: { domain: string | null; name: string; requires: readonly string[]; plug: RootMount }[] = [
  { domain: "auth", name: "inAppBrowserBanner", requires: [], plug: rootMounts_auth_inAppBrowserBanner },
  { domain: "phoneVerification", name: "recaptchaSlot", requires: [], plug: rootMounts_phoneVerification_recaptchaSlot },
];
