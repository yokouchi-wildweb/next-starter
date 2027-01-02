// src/lib/webTracking/consent.ts
//
// 区分ごとの同意の状態と、送ってよいかの判定(業者を知らない)。
// 状態はこのタブのメモリにだけ持つ。選択の保存は同意バナー / CMP の持ち物で、読み込み時と選択が変わった時に
// setWebTrackingConsent で渡してもらう。

import { webTrackingConfig } from "./config";
import type { WebTrackingCategory, WebTrackingConsent, WebTrackingRule } from "./types";

const current: Record<WebTrackingCategory, WebTrackingConsent> = { measurement: "unknown", ads: "unknown", recording: "unknown" };
const listeners = new Set<() => void>();

/** 今の同意の状態 */
export function getWebTrackingConsent(category: WebTrackingCategory): WebTrackingConsent {
  return current[category];
}

/**
 * 同意の状態を渡す。書いた区分だけが変わる。
 * 変わった区分がある時だけ、全部を書き終えてから購読者に 1 回知らせる
 */
export function setWebTrackingConsent(next: Partial<Record<WebTrackingCategory, WebTrackingConsent>>): void {
  let changed = false;
  for (const category of Object.keys(current) as WebTrackingCategory[]) {
    const value = next[category];
    if (value === undefined || value === current[category]) continue;
    current[category] = value;
    changed = true;
  }
  if (changed) for (const listener of [...listeners]) listener();
}

/** 同意の変化を購読する。戻り値で解除する */
export function subscribeWebTrackingConsent(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 関門の値と同意から、送ってよいかを決める(純関数)。知らない値は送らない */
export function decideWebTrackingAllowed(rule: WebTrackingRule, consent: WebTrackingConsent): boolean {
  if (rule === "always") return true;
  return rule === "consent" && consent === "granted";
}

/** 同意を待つ区分で、まだ回答が無いか(断られた・送らない区分は false) */
export function isWebTrackingPending(category: WebTrackingCategory): boolean {
  return webTrackingConfig[category] === "consent" && current[category] === "unknown";
}

/** 今、その区分を送ってよいか */
export function isWebTrackingAllowed(category: WebTrackingCategory): boolean {
  return decideWebTrackingAllowed(webTrackingConfig[category], current[category]);
}
