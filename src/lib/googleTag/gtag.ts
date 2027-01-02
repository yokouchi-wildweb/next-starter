// src/lib/googleTag/gtag.ts
//
// gtag.js の 1 本の読み込みと、GA4・広告の登録・送信(client だけ)。呼ぶのは送り先の項目(./plugs/webTrackers/)と広告の成果(./conversions.ts)。
// - GA4 と広告は同じ script を使うが、登録も宛先(send_to)も別。許された区分の ID だけを登録する
// - script が自分の URL を読む前に、鍵を消した URL を set で教える。set は後の全部の送信に効くが、
//   業者が自動で送る事件にも効くかは公式に書かれていないので、こちらが送る物には同じ値を直にも付ける
// - 広告の区分が開くまで、広告のための保存と利用を断る印を付ける(GA4 のデータも広告に使わせない)

import type { WebTrackingPage } from "@/lib/webTracking/points";

import { googleTagConfig } from "./config";

type GtagWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  [disable: `ga-disable-${string}`]: boolean | undefined;
};

const SCRIPT_SRC = "https://www.googletagmanager.com/gtag/js";

let loaded = false;
let adsRunning = false;
let adsRegistered = false;
/** GA4 の登録に付ける値(最初の画面から決まる。./GoogleTagLanding.tsx が置く) */
let ga4Params: Record<string, unknown> = {};
/** 今の画面(鍵を消してある) */
let pageFields: { page_location: string; page_referrer: string } | null = null;

const win = () => window as unknown as GtagWindow;

/** 命令を積む。script が読み込まれる前の分は、読み込まれた時に順に実行される */
function gtag(...args: unknown[]): void {
  const w = win();
  w.dataLayer = w.dataLayer ?? [];
  // gtag.js の公式の書き方と同じ形(arguments のまま積む。配列では受け取られない)
  w.gtag =
    w.gtag ??
    function () {
      w.dataLayer!.push(arguments);
    };
  w.gtag(...args);
}

const adsConsent = (value: "granted" | "denied") => ({ ad_storage: value, ad_user_data: value, ad_personalization: value });

/** 初めて呼ばれた時だけ: 広告の印 → URL → script の順に置く */
function load(id: string): void {
  if (loaded) return;
  loaded = true;
  gtag("consent", "default", adsConsent(adsRunning ? "granted" : "denied"));
  if (pageFields) gtag("set", pageFields);
  gtag("js", new Date());
  const script = document.createElement("script");
  script.async = true;
  script.src = `${SCRIPT_SRC}?id=${encodeURIComponent(id)}`;
  document.head.appendChild(script);
}

const fieldsOf = (page: WebTrackingPage) => ({ page_location: page.location, page_referrer: page.referrer });

/** 今の画面を覚え、読み込んだ後なら業者にも教える */
function setPage(page: WebTrackingPage): void {
  pageFields = fieldsOf(page);
  if (loaded) gtag("set", pageFields);
}

/** 広告の側から知らせる時: 同じ画面を GA4 が先に置いていれば触らない(GA4 の参照元を変えないため) */
function setPageFromAds(page: WebTrackingPage): void {
  if (pageFields?.page_location !== page.location) setPage(page);
}

/** GA4 の登録に付ける値を置く(登録より先に呼ぶ) */
export function setGa4Params(params: Record<string, unknown>): void {
  ga4Params = params;
}

export function startGa4(page: WebTrackingPage): void {
  setPage(page);
  load(googleTagConfig.measurementId);
  gtag("config", googleTagConfig.measurementId, { ...ga4Params, send_page_view: false });
}

/** GA4 の公式の止め方(ga-disable)。true の間は cookie も送信も無い */
export function setGa4Disabled(disabled: boolean): void {
  win()[`ga-disable-${googleTagConfig.measurementId}`] = disabled;
}

/** GA4 の ID だけへ送る(send_to が無いと、登録した全部の ID へ届く) */
export function sendGa4Event(name: string, params?: Record<string, unknown>): void {
  gtag("event", name, { ...pageFields, ...params, send_to: googleTagConfig.measurementId });
}

export function sendGa4PageView(page: WebTrackingPage): void {
  setPage(page);
  sendGa4Event("page_view", { page_title: page.title });
}

/** 広告を始める・再開する。広告の ID が無くても、GA4 のデータを広告に使ってよい印は付ける */
export function allowAds(page: WebTrackingPage | null): void {
  adsRunning = true;
  if (page) setPageFromAds(page);
  if (loaded) gtag("consent", "update", adsConsent("granted"));
  const { adsId } = googleTagConfig;
  if (!adsId || adsRegistered) return;
  adsRegistered = true;
  load(adsId);
  gtag("config", adsId, { send_page_view: false });
}

export function denyAds(): void {
  adsRunning = false;
  if (loaded) gtag("consent", "update", adsConsent("denied"));
}

/** 再訪の広告の一覧のための page_view。宛先は広告の ID だけで、GA4 の数は増えない */
export function sendAdsPageView(page: WebTrackingPage): void {
  setPageFromAds(page);
  if (googleTagConfig.adsId) gtag("event", "page_view", { ...fieldsOf(page), page_title: page.title, send_to: googleTagConfig.adsId });
}

/** 広告の成果を、起きた画面 page の URL で送る。広告が動いていなければ送らず false */
export function sendAdsConversion(params: Record<string, unknown> & { send_to: string }, page: WebTrackingPage): boolean {
  if (!adsRunning || !googleTagConfig.adsId) return false;
  gtag("event", "conversion", { ...fieldsOf(page), page_title: page.title, ...params });
  return true;
}
