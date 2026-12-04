// src/app/_layout/RootMounts.tsx
// 根の常駐の部品(点 rootMounts、D362)を描く: 生成された一覧を門番で絞り(閉じたドメインの部品は名前ごと消える)、項目ごとに Suspense の内側で描く。
// 描き方は枠の名前付きの点と同じ ./FrameParts。置くのは根の layout の 1 行(AppProviders の内側 = 門番の client の口の内側)。テスト: ./RootMounts.test.tsx
// 枠そのものの常駐の部品(アプリ内ブラウザの帯 ./InAppBrowserBanner、設定 inAppBrowserBanner)もここで描く

"use client";

import { rootMounts } from "./extensions/rootMounts";
import { FrameParts } from "./FrameParts";
import { InAppBrowserBanner } from "./InAppBrowserBanner";

export function RootMounts() {
  return (
    <>
      <FrameParts items={rootMounts} />
      <InAppBrowserBanner />
    </>
  );
}
