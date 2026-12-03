// 生成物・編集不可: pnpm generate extensions が src/domains/core/providerEvent/extensionPoints.ts から生成する
// providerEventProcessors: 差す側の <ドメイン>/plugs/providerEventProcessors/<名前>.ts(x) か <名前>/index.ts(x)(lib は <lib>/plugs/…)の export const processor(並びは<差す側>/<名前> の順、使う時に gate.plugs で閉じたドメインの項目を外す)

import type { ProviderEventProcessor } from "@/domains/core/providerEvent/types";

export const providerEventProcessors: { domain: string | null; name: string; requires: readonly string[]; load: () => Promise<ProviderEventProcessor> }[] = [
  { domain: "auth", name: "connectionEvents", requires: [], load: () => import("@/domains/core/auth/plugs/providerEventProcessors/connectionEvents").then((m) => m.processor) },
  { domain: "messaging", name: "channelWebhook", requires: [], load: () => import("@/domains/core/messaging/plugs/providerEventProcessors/channelWebhook").then((m) => m.processor) },
];
