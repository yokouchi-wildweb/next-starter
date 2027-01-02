// src/lib/googleTag/plugs/webTrackers/ga4.ts
// 点 webTrackers の項目: Google アナリティクス(GA4)。ID は設定 measurementId

import type { WebTracker } from "@/lib/webTracking/points";

import { googleTagConfig } from "../../config";
import { sendGa4Event, sendGa4PageView, setGa4Disabled, startGa4 } from "../../gtag";

export const tracker: WebTracker = {
  name: "ga4",
  category: "measurement",
  isConfigured: () => googleTagConfig.measurementId !== "",
  start: startGa4,
  stop: () => setGa4Disabled(true),
  resume: () => setGa4Disabled(false),
  pageView: sendGa4PageView,
  event: sendGa4Event,
};
