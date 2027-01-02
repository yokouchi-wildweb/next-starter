// 生成物・編集不可: pnpm generate extensions が src/lib/webTracking/extensionPoints.ts から生成する
// webTrackers: 差す側の <ドメイン>/plugs/webTrackers/<名前>.ts(x) か <名前>/index.ts(x)(lib は <lib>/plugs/…)の export const tracker(並びは<差す側>/<名前> の順、使う時に gate.plugs で閉じたドメインの項目を外す)
// 結び目: src/lib/webTracking/extensionPoints.ts の wire(一覧を門番で絞って lib の WebTrackingProvider に渡す)

"use client";

import { createElement, type ReactNode } from "react";

import { useGate } from "@/featureGate/client";
import { WebTrackingProvider } from "@/lib/webTracking";

import type { WebTracker } from "@/lib/webTracking/points";

import { tracker as webTrackers_clarity_clarity } from "@/lib/clarity/plugs/webTrackers/clarity";
import { tracker as webTrackers_googleTag_ga4 } from "@/lib/googleTag/plugs/webTrackers/ga4";
import { tracker as webTrackers_googleTag_googleAds } from "@/lib/googleTag/plugs/webTrackers/googleAds";

export const webTrackers: { domain: string | null; name: string; requires: readonly string[]; plug: WebTracker }[] = [
  { domain: null, name: "clarity", requires: [], plug: webTrackers_clarity_clarity },
  { domain: null, name: "ga4", requires: [], plug: webTrackers_googleTag_ga4 },
  { domain: null, name: "googleAds", requires: [], plug: webTrackers_googleTag_googleAds },
];

export function WebTrackingRoot({ children }: Readonly<{ children: ReactNode }>) {
  const gate = useGate();
  return createElement(WebTrackingProvider, { webTrackers: gate.plugs(webTrackers) }, children);
}
