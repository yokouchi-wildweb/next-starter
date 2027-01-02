// src/lib/clarity/plugs/webTrackers/clarity.ts
// 点 webTrackers の項目: Microsoft Clarity(画面の録画)。ID は設定 projectId。
// 画面の移動は Clarity が自分で見つけるので pageView は持たない。URL も自分で読むので readsUrl(鍵の載った画面では始めず、動いていれば止める。伏せる名前も渡す → ../../recorder.ts)

import type { WebTracker } from "@/lib/webTracking/points";

import { clarityConfig } from "../../config";
import { resumeRecording, startRecording, stopRecording } from "../../recorder";

export const tracker: WebTracker = {
  name: "clarity",
  category: "recording",
  readsUrl: true,
  isConfigured: () => clarityConfig.projectId !== "",
  start: startRecording,
  stop: stopRecording,
  resume: resumeRecording,
};
