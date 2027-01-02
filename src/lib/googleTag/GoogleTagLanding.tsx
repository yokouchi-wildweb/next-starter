"use client";

// src/lib/googleTag/GoogleTagLanding.tsx
// 最初に開いた画面から GA4 の登録の値を決めて置く。判別表は server の結び目(./wire.ts)から prop で届く。
// WebTrackingRoot の子に置く: 子の効果は親の効果より先に走るので、登録(中心が送り先を始める時)に必ず間に合う

import { useEffect } from "react";

import { googleTagConfig } from "./config";
import { setGa4Params } from "./gtag";
import { landingParams, type GoogleTagChannelDefinition } from "./landing";

export function GoogleTagLanding({ channels }: { channels: GoogleTagChannelDefinition[] }) {
  useEffect(() => {
    const { pathname, search } = window.location;
    setGa4Params(
      landingParams({ pathname, search, referrer: document.referrer }, channels, {
        paths: googleTagConfig.ignoreReferrerPaths,
        domains: googleTagConfig.ignoreReferrerDomains,
      }),
    );
    // 最初に開いた画面の 1 回で決まる(後の移動で作り直さない)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}
