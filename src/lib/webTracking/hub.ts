// src/lib/webTracking/hub.ts
//
// 解析の中心: 区分の許可に合わせて送り先を動かし、page_view と trackEvent を配る(React も業者も知らない)。
// - 許可の判定はここ 1 か所。送り先は許可を読まない
// - 送り先の誤りは画面へ出さない(console に 1 行)。始められなかった送り先は、以後呼ばない

import { isWebTrackingAllowed, subscribeWebTrackingConsent } from "./consent";
import type { WebTracker, WebTrackingCategory, WebTrackingPage } from "./types";

/** 最初の画面の準備が済むまでに預かる trackEvent の上限(根の部品が描かれない画面でたまり続けないように) */
const MAX_WAITING = 50;

type Slot = {
  tracker: WebTracker;
  state: "idle" | "running" | "stopped" | "failed";
  /** 今の一覧に在るか */
  listed: boolean;
  /** 最後に届けた表示の番号 */
  seen: number;
};

type Visit = Omit<WebTrackingPage, "title"> & { number: number };

export type WebTrackingHub = {
  /** 送り先の一覧を置く(何度呼んでもよい。同じ名前は初めの 1 つを使い続け、消えた名前は止める) */
  setTrackers(trackers: readonly WebTracker[]): void;
  /** 今の URL を知らせる。前と同じ path なら新しい表示と数えない(効果の二重の実行で増えない) */
  showPage(page: { path: string; location: string; documentReferrer: string }): void;
  event(name: string, params?: Record<string, unknown>): void;
};

export function createWebTrackingHub(deps: {
  isAllowed(category: WebTrackingCategory): boolean;
  subscribe(listener: () => void): unknown;
  title(): string;
}): WebTrackingHub {
  const slots = new Map<string, Slot>();
  let listed = false;
  let visit: Visit | null = null;
  // 子の部品の効果は根の部品の効果より先に走るので、最初の画面の trackEvent は先に届く。一覧と最初の表示が揃うまで預かる
  let waiting: [string, Record<string, unknown> | undefined][] | null = [];

  const attempt = (slot: Slot, what: string, run: () => void): boolean => {
    try {
      run();
      return true;
    } catch (error) {
      console.error(`[webTracking] ${slot.tracker.name} の ${what} に失敗しました`, error);
      return false;
    }
  };

  const isOpen = (slot: Slot): boolean => {
    if (!slot.listed || !deps.isAllowed(slot.tracker.category)) return false;
    let configured = false;
    attempt(slot, "isConfigured", () => {
      configured = slot.tracker.isConfigured();
    });
    return configured;
  };

  const sync = () => {
    for (const slot of slots.values()) {
      const { tracker } = slot;
      const open = isOpen(slot);
      if (slot.state === "idle" && open) {
        slot.state = attempt(slot, "start", () => tracker.start()) ? "running" : "failed";
      } else if (slot.state === "running" && !open) {
        slot.state = "stopped";
        attempt(slot, "stop", () => tracker.stop());
      } else if (slot.state === "stopped" && open) {
        slot.state = "running";
        attempt(slot, "resume", () => tracker.resume());
      }
    }
    deliver();
  };

  /** 今の表示をまだ受け取っていない、動いている送り先へ 1 回だけ届ける */
  const deliver = () => {
    if (!listed || !visit) return;
    const { number, ...page } = visit;
    for (const slot of slots.values()) {
      if (slot.state !== "running" || slot.seen === number) continue;
      slot.seen = number;
      attempt(slot, "pageView", () => slot.tracker.pageView?.({ ...page, title: deps.title() }));
    }
    if (waiting) {
      const held = waiting;
      waiting = null;
      for (const [name, params] of held) event(name, params);
    }
  };

  const event = (name: string, params?: Record<string, unknown>) => {
    if (waiting) {
      if (waiting.length < MAX_WAITING) waiting.push([name, params]);
      return;
    }
    for (const slot of slots.values()) {
      if (slot.state !== "running" || slot.tracker.category !== "measurement") continue;
      attempt(slot, "event", () => slot.tracker.event?.(name, params));
    }
  };

  deps.subscribe(sync);

  return {
    setTrackers(trackers) {
      listed = true;
      for (const slot of slots.values()) slot.listed = false;
      for (const tracker of trackers) {
        const slot = slots.get(tracker.name);
        if (slot) slot.listed = true;
        else slots.set(tracker.name, { tracker, state: "idle", listed: true, seen: 0 });
      }
      sync();
    },
    showPage({ path, location, documentReferrer }) {
      if (visit?.path === path) return;
      visit = { path, location, referrer: visit ? visit.location : documentReferrer, number: (visit?.number ?? 0) + 1 };
      deliver();
    },
    event,
  };
}

/** このタブの中心(ブラウザだけで使う) */
export const webTrackingHub = createWebTrackingHub({
  isAllowed: isWebTrackingAllowed,
  subscribe: subscribeWebTrackingConsent,
  title: () => document.title,
});

/**
 * 任意の事件を、区分 measurement の許された送り先へ送る。許されていない間の事件は捨てる(後から送らない)。
 * サーバーでは何もしない
 */
export function trackEvent(eventName: string, eventParams?: Record<string, unknown>): void {
  if (typeof window === "undefined") return;
  webTrackingHub.event(eventName, eventParams);
}
