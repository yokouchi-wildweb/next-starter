// src/domains/core/auth/hooks/useInAppBrowser.ts
// アプリ内ブラウザの見分け(lib inAppBrowser)を画面で使う hook(D64)。
// - 見分けは描いた後(mount の後)に navigator.userAgent と location.href で行う: サーバーの描画と最初の描画は null(ずれない)
// - reopen(): 手段が url / intent なら移る(アプリが外のブラウザで開く)。text は移る手段が無いので何もしない(画面が手順の文を出す)
// 見分けは案内のためだけで、許す・断るに使わない(名乗りは偽れる)

"use client";

import { useCallback, useEffect, useState } from "react";

import { detectInAppBrowser, type InAppBrowserDetection } from "@/lib/inAppBrowser";

export function useInAppBrowser() {
  const [detection, setDetection] = useState<InAppBrowserDetection | null>(null);

  useEffect(() => {
    setDetection(detectInAppBrowser(window.navigator.userAgent, { url: window.location.href }));
  }, []);

  const reopen = useCallback(() => {
    // 押した時の URL で作り直す(描いた後に URL が変わっていても今のページを開く)
    const current = detectInAppBrowser(window.navigator.userAgent, { url: window.location.href }).reopen;
    if (current && current.kind !== "text") window.location.assign(current.value);
  }, []);

  /** アプリ内ブラウザの中か(見分ける前は false) */
  const inside = detection?.app != null;

  return { detection, inside, reopen } as const;
}
