// src/lib/webTracking/config.ts
//
// ブラウザの解析の関門の設定(既定 + 上書き)。上書きは src/config/lib/webTracking.config.ts(@lib-config/webTracking)。
// 置き方: src/lib/README.md「設定の届け方」。合成: @/lib/defineConfig
// ここが決めるのは「区分ごとに送ってよいか」だけ。どこへ送るかは送り先の側の設定(ID)で決まる。
// 管理画面の DAU などのサーバー側の集計(domains/core/analytics)とは別物で、この設定の影響を受けない。

import { defineConfig, type OverrideOf } from "@/lib/defineConfig";
import override from "@lib-config/webTracking";

import type { WebTrackingRules } from "./types";

const defaults: WebTrackingRules = {
  // 区分ごとの値 1 つ: "off"(既定) = 送らない | "consent" = 同意が出るまで送らない(setWebTrackingConsent) | "always" = 同意を待たずに送る
  // 計測: 見られたページ・trackEvent
  measurement: "off",
  // 広告: 広告の成果
  ads: "off",
  // 画面の録画: 利用者の操作と画面を記録して送る
  recording: "off",
};

export const webTrackingConfigDef = defineConfig(defaults, { label: "webTracking" });

/** 上書きのファイルの型(`export default { ... } satisfies WebTrackingOverride`) */
export type WebTrackingOverride<E extends object = Record<never, never>> = OverrideOf<typeof webTrackingConfigDef, E>;

/** 合成済みの設定(読み込み時に 1 回作る) */
export const webTrackingConfig: WebTrackingRules = webTrackingConfigDef.compose(override);
