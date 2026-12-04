// src/app/_layout/InAppBrowserBanner.tsx
// 根の枠の部品、アプリ内ブラウザの帯(D64 (2)(4)、D133 で auth から枠へ)。RootMounts が描く:
// - 開き直しの印(openExternalBrowser)を URL から消す: 通常のブラウザへ移った後のページで 1 回(印がある時だけ replaceState)。帯の入切に関わらず行う
// - 帯: 設定 ROOT_LAYOUT_CONFIG.inAppBrowserBanner.enabled が true(既定 false)で、アプリ内ブラウザの中の時だけ、画面の下に文と『通常ブラウザで開く』
//   (移る手段が無い時は手順の文)。閉じるとそのページの間は出さない。見た目の仕上げは Designer
// 見分けは lib inAppBrowser の純粋な関数に、ここで読んだ navigator / location を渡す(枠はドメインを読まない。サーバーの描画と最初の描画は null)。
// 見分けは案内のためだけで、許す・断るに使わない(名乗りは偽れる)

"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { XIcon } from "lucide-react";

import { Button } from "@/components/Button/Button";
import { Flex } from "@/components/Layout/Flex";
import { Stack } from "@/components/Layout/Stack";
import { Para } from "@/components/TextBlocks/Para";
import { useFrameDimsStyle } from "@/lib/frameDims";
import { detectInAppBrowser, stripReopenMark, type InAppBrowserDetection } from "@/lib/inAppBrowser";
import { zLayerClass } from "@/lib/zLayer";

import { ROOT_LAYOUT_CONFIG } from "./config";

/** 変わりを知らせない(描いた時の URL で見分ける。押した時は今の URL で作り直す) */
const subscribeNothing = () => () => {};
const readHref = () => window.location.href;
const readServerHref = () => null;

export function InAppBrowserBanner() {
  const href = useSyncExternalStore<string | null>(subscribeNothing, readHref, readServerHref);
  const detection = useMemo<InAppBrowserDetection | null>(
    () => (href === null ? null : detectInAppBrowser(window.navigator.userAgent, { url: href })),
    [href],
  );
  const [closed, setClosed] = useState(false);
  const frameDims = useFrameDimsStyle();

  useEffect(() => {
    const stripped = stripReopenMark(window.location.href);
    if (stripped) window.history.replaceState(window.history.state, "", stripped);
  }, []);

  const { enabled, texts } = ROOT_LAYOUT_CONFIG.inAppBrowserBanner;
  if (!enabled || closed || detection?.app == null || !detection.reopen) {
    return null;
  }

  const reopen = () => {
    // 押した時の URL で作り直す(描いた後に URL が変わっていても今のページを開く)
    const current = detectInAppBrowser(window.navigator.userAgent, { url: window.location.href }).reopen;
    if (current && current.kind !== "text") window.location.assign(current.value);
  };

  return (
    <Stack
      gap="sm"
      role="region"
      aria-label={texts.body}
      style={frameDims}
      data-slot="in-app-browser-banner"
      className={`fixed inset-x-0 bottom-[calc(var(--app-bottom-nav-height)+var(--app-safe-area-bottom))] ${zLayerClass("forefront")} border-t border-warning bg-background`}
      padding="md"
    >
      <Flex align="start" gap="sm">
        <Para size="sm" className="my-0 flex-1">
          {texts.body}
        </Para>
        <Button type="button" variant="ghost" size="icon" aria-label={texts.closeLabel} onClick={() => setClosed(true)}>
          <XIcon className="size-4" />
        </Button>
      </Flex>
      {detection.reopen.kind === "text" ? (
        <Para size="sm" tone="muted" className="my-0 break-all">
          {texts.iosSteps}
        </Para>
      ) : (
        <Button type="button" variant="outline" className="w-full" onClick={reopen}>
          {texts.reopenLabel}
        </Button>
      )}
    </Stack>
  );
}
