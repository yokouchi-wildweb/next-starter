"use client";

// src/lib/webTracking/useWebTrackingConsent.ts

import { useSyncExternalStore } from "react";

import { webTrackingConfig } from "./config";
import { decideWebTrackingAllowed, getWebTrackingConsent, subscribeWebTrackingConsent } from "./consent";
import type { WebTrackingCategory, WebTrackingConsent, WebTrackingRule } from "./types";

/**
 * 区分の関門の値・同意の状態・送ってよいかを購読するフック。
 * 同意バナーの出し分け(rule が "consent" で consent が "unknown" の区分がある時だけ出す等)に使う。
 * サーバーでの描画では consent = unknown として判定する。
 */
export function useWebTrackingConsent(category: WebTrackingCategory): { rule: WebTrackingRule; consent: WebTrackingConsent; allowed: boolean } {
  const consent = useSyncExternalStore(
    subscribeWebTrackingConsent,
    () => getWebTrackingConsent(category),
    () => "unknown" as const,
  );
  const rule = webTrackingConfig[category];
  return { rule, consent, allowed: decideWebTrackingAllowed(rule, consent) };
}
