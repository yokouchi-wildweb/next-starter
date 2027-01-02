// src/lib/googleTag/useGoogleAdsConversion.test.tsx
//
// 広告の成果のフックの検査(jsdom。解析の入口は本物、業者の script は読み込まず、積まれた命令を見る)。
// - 表示の直後に出した成果は、送り先の準備の後に 1 回届く
// - 1 つの画面の 2 種類の成果はどちらも届き、同じ成果・同じ取引は増えない。宛先が空なら何もしない
// - 同意の回答待ちの間は預かり、許された時に起きた画面の URL で送る
import { after, before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createElement, StrictMode, useEffect, type ReactNode } from "react";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><head></head><body></body></html>", { url: "https://a.test/done?t=SECRET" });
const g = globalThis as Record<string, unknown>;
g.window = dom.window;
g.document = dom.window.document;
g.HTMLElement = dom.window.HTMLElement;
g.Node = dom.window.Node;
g.IS_REACT_ACT_ENVIRONMENT = true;

mock.module("next/navigation", {
  namedExports: { usePathname: () => dom.window.location.pathname, useSearchParams: () => new URLSearchParams(dom.window.location.search) },
});

let act: typeof import("react").act;
let createRoot: typeof import("react-dom/client").createRoot;
let webTracking: typeof import("@/lib/webTracking");
let googleAds: typeof import("./plugs/webTrackers/googleAds").tracker;
let fireOf: () => (key: string, options?: { transactionId?: string }) => void;
before(async () => {
  ({ act } = await import("react"));
  ({ createRoot } = await import("react-dom/client"));
  const { googleTagConfig } = await import("./config");
  Object.assign(googleTagConfig, { measurementId: "", adsId: "AW-TEST" });
  Object.assign(googleTagConfig.conversions, { signup: "AW-TEST/signup", coinPurchase: "AW-TEST/buy", lead: "AW-TEST/lead", blank: "" });
  webTracking = await import("@/lib/webTracking");
  ({ tracker: googleAds } = await import("./plugs/webTrackers/googleAds"));
  const { useGoogleAdsConversion } = await import("./useGoogleAdsConversion");
  // テストで足した名前は型に無いので、字で受ける形に広げる
  fireOf = function useFire() {
    return useGoogleAdsConversion().fire as (key: string, options?: { transactionId?: string }) => void;
  };
});
after(() => dom.window.close());

/** 送られた成果(宛先・起きた画面)を取り出して空にする */
const takeConversions = () => {
  const layer = (dom.window as unknown as { dataLayer?: ArrayLike<unknown>[] }).dataLayer ?? [];
  return layer
    .splice(0)
    .map((entry) => Array.from(entry) as [string, string, { send_to: string; page_location: string }])
    .filter(([command, name]) => command === "event" && name === "conversion")
    .map(([, , params]) => [params.send_to, params.page_location]);
};

function Page({ run }: { run: (fire: ReturnType<typeof fireOf>) => void }) {
  const useFire = fireOf;
  const fire = useFire();
  useEffect(() => run(fire));
  return null;
}

/** 根の layout と同じ並び: 画面の中身が先、解析の根の部品が後 */
const view = (page: ReactNode) =>
  createElement(StrictMode, null, page, createElement(webTracking.WebTrackingProvider, { webTrackers: [{ plug: googleAds }] }));

test("回答待ちの間は預かり、許された時に起きた画面の URL で 1 回ずつ送る。宛先が空の名前は何もしない", async () => {
  const { webTrackingConfig } = await import("../webTracking/config");
  webTrackingConfig.ads = "consent";
  const run = (fire: ReturnType<typeof fireOf>) => {
    fire("signup");
    fire("lead");
    fire("blank");
    fire("coinPurchase", { transactionId: "r1" });
  };
  const root = createRoot(dom.window.document.createElement("div"));
  await act(async () => root.render(view(createElement(Page, { run }))));
  await act(async () => root.render(view(createElement(Page, { run }))));
  assert.deepEqual(takeConversions(), []);

  dom.reconfigure({ url: "https://a.test/next" });
  await act(async () => root.render(view(null)));
  await act(async () => webTracking.setWebTrackingConsent({ ads: "granted" }));
  assert.deepEqual(takeConversions(), [
    ["AW-TEST/signup", "https://a.test/done"],
    ["AW-TEST/lead", "https://a.test/done"],
    ["AW-TEST/buy", "https://a.test/done"],
  ]);
  await act(async () => root.unmount());
});

test("許された後: 表示の直後の成果は新しい画面の URL で 1 回。同じ取引は別の mount でも増えず、取引の無い成果は mount ごとに 1 回", async () => {
  dom.reconfigure({ url: "https://a.test/again" });
  const run = (fire: ReturnType<typeof fireOf>) => {
    fire("signup");
    fire("coinPurchase", { transactionId: "r1" });
    fire("coinPurchase", { transactionId: "r2" });
  };
  const root = createRoot(dom.window.document.createElement("div"));
  await act(async () => root.render(view(createElement(Page, { run }))));
  await act(async () => root.render(view(createElement(Page, { run }))));
  assert.deepEqual(takeConversions(), [
    ["AW-TEST/signup", "https://a.test/again"],
    ["AW-TEST/buy", "https://a.test/again"],
  ]);
  await act(async () => root.unmount());
});

test("断られた後の成果は捨て、後で許されても送らない", async () => {
  await act(async () => webTracking.setWebTrackingConsent({ ads: "denied" }));
  const run = (fire: ReturnType<typeof fireOf>) => fire("signup");
  const root = createRoot(dom.window.document.createElement("div"));
  await act(async () => root.render(view(createElement(Page, { run }))));
  await act(async () => webTracking.setWebTrackingConsent({ ads: "granted" }));
  await act(async () => root.render(view(createElement(Page, { run }))));
  assert.deepEqual(takeConversions(), []);
  await act(async () => root.unmount());
});
