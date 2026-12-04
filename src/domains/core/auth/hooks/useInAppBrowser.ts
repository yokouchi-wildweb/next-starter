// src/domains/core/auth/hooks/useInAppBrowser.ts
// アプリ内ブラウザの見分け(lib inAppBrowser)を auth の画面(案内 InAppBrowserGuide)で使う hook(D64)。ページ全体の帯は根の枠が自分で見分ける。
// - 見分けは navigator.userAgent と location.href で行う: サーバーの描画と hydration の最初の描画は null(ずれない)。
//   今の URL は useSyncExternalStore で読む(サーバーの値 null → client の値。effect の中で state を書かない)
// - reopen(): 手段が url / intent なら移る(アプリが通常のブラウザで開く)。text は移る手段が無いので何もしない(画面が手順の文を出す)
// 見分けは案内のためだけで、許す・断るに使わない(名乗りは偽れる)

"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

import { detectInAppBrowser, type InAppBrowserDetection } from "@/lib/inAppBrowser";

/** 変わりを知らせない(描いた時の URL で見分ける。押した時は reopen が今の URL で作り直す) */
const subscribeNothing = () => () => {};
const readHref = () => window.location.href;
const readServerHref = () => null;

export function useInAppBrowser() {
  const href = useSyncExternalStore<string | null>(subscribeNothing, readHref, readServerHref);
  const detection = useMemo<InAppBrowserDetection | null>(
    () => (href === null ? null : detectInAppBrowser(window.navigator.userAgent, { url: href })),
    [href],
  );

  const reopen = useCallback(() => {
    // 押した時の URL で作り直す(描いた後に URL が変わっていても今のページを開く)
    const current = detectInAppBrowser(window.navigator.userAgent, { url: window.location.href }).reopen;
    if (current && current.kind !== "text") window.location.assign(current.value);
  }, []);

  /** アプリ内ブラウザの中か(見分ける前は false) */
  const inside = detection?.app != null;

  return { detection, inside, reopen } as const;
}
