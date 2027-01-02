// src/lib/googleTag/plugs/webTrackers/googleAds.ts
// 点 webTrackers の項目: Google 広告。ID は設定 adsId。
// GA4 だけを使うリポでも動く: 区分 ads が開いている間だけ、GA4 のデータを広告に使ってよい印を付ける

import type { WebTracker } from "@/lib/webTracking/points";

import { googleTagConfig } from "../../config";
import { allowAds, denyAds, sendAdsPageView } from "../../gtag";

export const tracker: WebTracker = {
  name: "googleAds",
  category: "ads",
  isConfigured: () => googleTagConfig.adsId !== "" || googleTagConfig.measurementId !== "",
  start: allowAds,
  stop: denyAds,
  resume: () => allowAds(null),
  pageView: sendAdsPageView,
};
