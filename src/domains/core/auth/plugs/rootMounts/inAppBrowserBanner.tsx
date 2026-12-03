// src/domains/core/auth/plugs/rootMounts/inAppBrowserBanner.tsx
// 根の常駐の部品(点 rootMounts、D362)、アプリ内ブラウザの帯(D64 (2)(4)):
// - 開き直しの印(openExternalBrowser)を URL から消す: 外のブラウザへ移った後のページで 1 回(印がある時だけ replaceState)。帯の入切に関わらず行う
// - 帯: 設定 authConfig.inAppBrowser.banner が true(既定 false)で、アプリ内ブラウザの中の時だけ、画面の下に文と『外のブラウザで開く』
//   (移る手段が無い時は手順の文)。閉じるとそのページの間は出さない。見た目の仕上げは Designer
// 閉じた auth では門番が外す

"use client";

import { useEffect, useState } from "react";
import { XIcon } from "lucide-react";

import type { RootMount } from "@/app/_layout/points";
import { Button } from "@/components/Button/Button";
import { Flex } from "@/components/Layout/Flex";
import { Stack } from "@/components/Layout/Stack";
import { Para } from "@/components/TextBlocks/Para";
import { authConfig } from "@/domains/core/auth/config";
import { useInAppBrowser } from "@/domains/core/auth/hooks/useInAppBrowser";
import { useFrameDimsStyle } from "@/lib/frameDims";
import { stripReopenMark } from "@/lib/inAppBrowser";
import { zLayerClass } from "@/lib/zLayer";

function InAppBrowserBanner() {
  const { detection, inside, reopen } = useInAppBrowser();
  const [closed, setClosed] = useState(false);
  const frameDims = useFrameDimsStyle();

  useEffect(() => {
    const stripped = stripReopenMark(window.location.href);
    if (stripped) window.history.replaceState(window.history.state, "", stripped);
  }, []);

  const { banner, texts } = authConfig.inAppBrowser;
  if (!banner || closed || !inside || !detection?.reopen) {
    return null;
  }

  return (
    <Stack
      gap="sm"
      role="region"
      aria-label={texts.banner}
      style={frameDims}
      data-slot="in-app-browser-banner"
      className={`fixed inset-x-0 bottom-[calc(var(--app-bottom-nav-height)+var(--app-safe-area-bottom))] ${zLayerClass("forefront")} border-t border-warning bg-background`}
      padding="md"
    >
      <Flex align="start" gap="sm">
        <Para size="sm" className="my-0 flex-1">
          {texts.banner}
        </Para>
        <Button type="button" variant="ghost" size="icon" aria-label="閉じる" onClick={() => setClosed(true)}>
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

export const mount: RootMount = InAppBrowserBanner;
