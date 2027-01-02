// src/lib/webTracking/hub.ts
//
// 解析の中心: 区分の許可に合わせて送り先を動かし、page_view と trackEvent を配る(React も業者も知らない)。
// - 許可の判定はここ 1 か所。送り先は許可を読まない
// - URL に載った鍵を消すのもここ 1 か所。自分で URL を読む送り先(readsUrl)は、鍵の載った画面では動かさない
// - 送り先の誤りは画面へ出さない(console に 1 行)。始められなかった送り先は、以後呼ばない

import { webTrackingConfig } from "./config";
import { isWebTrackingAllowed, isWebTrackingPending, subscribeWebTrackingConsent } from "./consent";
import { stripSecretParams } from "./secretParams";
import type { WebTracker, WebTrackingCategory, WebTrackingPage } from "./types";

/** 預かる上限。trackEvent(最初の画面の準備が済むまで)と、区分の答えを待つ物のそれぞれ */
const MAX_WAITING = 50;

type Slot = {
  tracker: WebTracker;
  state: "idle" | "running" | "stopped" | "failed";
  /** 今の一覧に在るか */
  listed: boolean;
  /** 最後に届けた表示の番号(0 = まだ 1 度も届けていない) */
  seen: number;
};

type Visit = {
  number: number;
  /** 鍵を消す前の path。同じ画面の知らせかを比べるだけで、外へ出さない */
  rawPath: string;
  /** 送り先へ渡す形(鍵を消してある) */
  path: string;
  location: string;
  referrer: string;
  /** 画面の URL か document.referrer に鍵が在る */
  secret: boolean;
};

/** 今の画面。path は比べる形にそろえてある(同じ画面はいつも同じ字) */
export type CurrentPage = { path: string; location: string; documentReferrer: string };

/** 区分が許されたら送る物 */
export type WhenAllowed = {
  /** 送る。page = 頼んだ時の画面(預かっている間に画面が変わっても、起きた画面の URL で送れるように) */
  send(page: WebTrackingPage): void;
  /** 断られた・送らない区分・上限を超えた。この後 send は呼ばれない */
  drop?(): void;
};

export type WebTrackingHub = {
  /** 送り先の一覧を置く(何度呼んでもよい。同じ名前は初めの 1 つを使い続け、消えた名前は止める) */
  setTrackers(trackers: readonly WebTracker[]): void;
  /** URL が変わったかもしれない時に呼ぶ。今の画面を読み、前と同じ path なら新しい表示と数えない(効果の二重の実行で増えない) */
  showPage(): void;
  event(name: string, params?: Record<string, unknown>): void;
  /** 許されていれば今送り、準備の前と同意の回答待ちの間は預かる。どちらでもなければ捨てる */
  whenAllowed(category: WebTrackingCategory, task: WhenAllowed): void;
};

export function createWebTrackingHub(deps: {
  currentPage(): CurrentPage;
  isAllowed(category: WebTrackingCategory): boolean;
  isPending(category: WebTrackingCategory): boolean;
  subscribe(listener: () => void): unknown;
  title(): string;
  secretParams(): readonly string[];
}): WebTrackingHub {
  const slots = new Map<string, Slot>();
  let listed = false;
  let visit: Visit | null = null;
  /** このタブで最初に開いた画面の参照元(鍵を消してある) */
  let landingReferrer = "";
  // 子の部品の効果は根の部品の効果より先に走るので、最初の画面の trackEvent は先に届く。一覧と最初の表示が揃うまで預かる
  let waiting: [string, Record<string, unknown> | undefined][] | null = [];
  let held: { category: WebTrackingCategory; task: WhenAllowed; page: WebTrackingPage }[] = [];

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
    if (slot.tracker.readsUrl && visit?.secret) return false;
    let configured = false;
    attempt(slot, "isConfigured", () => {
      configured = slot.tracker.isConfigured();
    });
    return configured;
  };

  const pageFor = (slot: Slot, { path, location, referrer }: Visit): WebTrackingPage => ({
    path,
    location,
    title: deps.title(),
    referrer: slot.seen === 0 ? landingReferrer : referrer,
  });

  /** 一覧・許可・今の画面のどれかが変わるたびに、送り先の状態を合わせてから今の画面を届ける */
  const sync = () => {
    const now = visit;
    if (!listed || !now) return;
    for (const slot of slots.values()) {
      const { tracker } = slot;
      const open = isOpen(slot);
      if (slot.state === "idle" && open) {
        slot.state = attempt(slot, "start", () => tracker.start(pageFor(slot, now))) ? "running" : "failed";
      } else if (slot.state === "running" && !open) {
        slot.state = "stopped";
        attempt(slot, "stop", () => tracker.stop());
      } else if (slot.state === "stopped" && open) {
        slot.state = "running";
        attempt(slot, "resume", () => tracker.resume());
      }
    }
    // 今の画面をまだ受け取っていない、動いている送り先へ 1 回だけ届ける
    for (const slot of slots.values()) {
      if (slot.state !== "running" || slot.seen === now.number) continue;
      const page = pageFor(slot, now);
      slot.seen = now.number;
      attempt(slot, "pageView", () => slot.tracker.pageView?.(page));
    }
    if (waiting) {
      const events = waiting;
      waiting = null;
      for (const [name, params] of events) event(name, params);
    }
    const tasks = held;
    held = [];
    for (const entry of tasks) settle(entry);
  };

  /**
   * 今の画面を確かめ、変わっていれば page_view を先に届ける。
   * 移動の直後は、移った先の部品の効果が根の部品の効果より先に走る。送る側からも確かめないと、事件が前の画面の URL で送られる
   */
  const showPage = () => {
    const { path, location, documentReferrer } = deps.currentPage();
    if (visit?.rawPath === path) return;
    const names = deps.secretParams();
    const shownPath = stripSecretParams(path, names);
    const from = stripSecretParams(documentReferrer, names);
    if (!visit) landingReferrer = from.url;
    visit = {
      number: (visit?.number ?? 0) + 1,
      rawPath: path,
      path: shownPath.url,
      location: stripSecretParams(location, names).url,
      referrer: visit ? visit.location : landingReferrer,
      secret: shownPath.found || from.found,
    };
    sync();
  };

  const settle = (entry: (typeof held)[number]) => {
    const { category, task, page } = entry;
    // waiting が null = 一覧と最初の画面が揃い、送り先の状態が合っている
    const ready = waiting === null;
    try {
      if (ready && deps.isAllowed(category)) task.send(page);
      else if ((!ready || deps.isPending(category)) && held.length < MAX_WAITING) held.push(entry);
      else task.drop?.();
    } catch (error) {
      console.error(`[webTracking] ${category} の送信に失敗しました`, error);
    }
  };

  const event = (name: string, params?: Record<string, unknown>) => {
    showPage();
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
    showPage,
    event,
    whenAllowed(category, task) {
      showPage();
      if (!visit) return;
      const { path, location, referrer } = visit;
      settle({ category, task, page: { path, location, referrer, title: deps.title() } });
    },
  };
}

/** このタブの中心(ブラウザだけで使う) */
export const webTrackingHub = createWebTrackingHub({
  currentPage() {
    const { origin, pathname, search } = window.location;
    // ? の後は 1 つの書き方にそろえる(空白の %20 と + の違いなどで、同じ画面を 2 回数えないように)。# の後は見ない
    const query = new URLSearchParams(search).toString();
    const path = query ? `${pathname}?${query}` : pathname;
    return { path, location: `${origin}${path}`, documentReferrer: document.referrer };
  },
  isAllowed: isWebTrackingAllowed,
  isPending: isWebTrackingPending,
  subscribe: subscribeWebTrackingConsent,
  title: () => document.title,
  secretParams: () => webTrackingConfig.secretParams,
});

/**
 * 任意の事件を、区分 measurement の許された送り先へ送る。許されていない間の事件は捨てる(後から送らない)。
 * サーバーでは何もしない
 */
export function trackEvent(eventName: string, eventParams?: Record<string, unknown>): void {
  if (typeof window === "undefined") return;
  webTrackingHub.event(eventName, eventParams);
}

/**
 * 1 回だけの大事な物(広告の成果など)を、区分が許されたら送る。許されていれば今送り、最初の画面の準備の前と、
 * 同意の回答待ちの間はこのタブで預かる。断られた・送らない区分なら捨てて drop を呼ぶ。サーバーでは何もしない
 */
export function sendWhenAllowed(category: WebTrackingCategory, task: WhenAllowed): void {
  if (typeof window === "undefined") return;
  webTrackingHub.whenAllowed(category, task);
}
