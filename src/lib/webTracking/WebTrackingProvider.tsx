"use client";

// src/lib/webTracking/WebTrackingProvider.tsx
// 根に 1 度だけ置く部品: 送り先の一覧を中心(./hub.ts)へ渡し、URL の変化を知らせる。DOM は出さない

import { Suspense, useEffect, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";

import { webTrackingHub } from "./hub";
import type { WebTracker } from "./types";

/** URL を読む葉。読むと描画が要求を待つので、子(children)を待たせないよう自分の Suspense の中に置く */
function PageViews() {
  const pathname = usePathname();
  const search = useSearchParams()?.toString() ?? "";

  useEffect(() => {
    if (!pathname) return;
    const path = search ? `${pathname}?${search}` : pathname;
    webTrackingHub.showPage({ path, location: `${window.location.origin}${path}`, documentReferrer: document.referrer });
  }, [pathname, search]);

  return null;
}

export function WebTrackingProvider({
  webTrackers,
  children,
}: Readonly<{ webTrackers: readonly { plug: WebTracker }[]; children?: ReactNode }>) {
  // 一覧は描くたびに新しい配列で届く。中心は名前で見分けるので、何度渡しても start は 1 回
  useEffect(() => {
    webTrackingHub.setTrackers(webTrackers.map(({ plug }) => plug));
  }, [webTrackers]);

  return (
    <>
      <Suspense fallback={null}>
        <PageViews />
      </Suspense>
      {children}
    </>
  );
}
