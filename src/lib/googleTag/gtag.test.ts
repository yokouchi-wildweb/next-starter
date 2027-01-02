// src/lib/googleTag/gtag.test.ts
//
// GA4 と広告の登録・送信の検査(jsdom。業者の script は読み込まず、積まれた命令を見る)。1 つのタブの流れを順に追う:
// GA4 だけ許された → 広告も許された → 広告が取り消された → GA4 が取り消された
import { after, before, test } from "node:test";
import assert from "node:assert/strict";

import { JSDOM } from "jsdom";

import type { WebTrackingPage } from "@/lib/webTracking/points";

const dom = new JSDOM("<!doctype html><html><head></head><body></body></html>", { url: "https://a.test/a?t=SECRET" });
const g = globalThis as Record<string, unknown>;
g.window = dom.window;
g.document = dom.window.document;

const page = (path: string, referrer = ""): WebTrackingPage => ({ path, location: `https://a.test${path}`, title: path, referrer });
/** 積まれた命令を取り出して空にする(業者の script は読み込まれないので、積まれたまま残る) */
const take = () => {
  const layer = (dom.window as unknown as { dataLayer?: ArrayLike<unknown>[] }).dataLayer ?? [];
  return layer.splice(0).map((entry) => Array.from(entry));
};
const scripts = () => [...dom.window.document.querySelectorAll("script")].map((script) => script.src);
const ads = (value: string) => ({ ad_storage: value, ad_user_data: value, ad_personalization: value });

let ga4: typeof import("./plugs/webTrackers/ga4").tracker;
let googleAds: typeof import("./plugs/webTrackers/googleAds").tracker;
let sendAdsConversion: typeof import("./gtag").sendAdsConversion;
before(async () => {
  const { googleTagConfig } = await import("./config");
  Object.assign(googleTagConfig, { measurementId: "G-TEST", adsId: "AW-TEST" });
  ({ tracker: ga4 } = await import("./plugs/webTrackers/ga4"));
  ({ tracker: googleAds } = await import("./plugs/webTrackers/googleAds"));
  const gtag = await import("./gtag");
  ({ sendAdsConversion } = gtag);
  gtag.setGa4Params({ ignore_referrer: true });
});
after(() => dom.window.close());

test("GA4 だけ: 広告を断る印 → URL → script の順に置き、自動の page_view を切って GA4 の ID だけを登録する", () => {
  ga4.start(page("/a", "https://from.test/"), { secretParams: [] });
  const calls = take();
  const fields = { page_location: "https://a.test/a", page_referrer: "https://from.test/" };
  assert.deepEqual(calls[0], ["consent", "default", ads("denied")]);
  assert.deepEqual(calls[1], ["set", fields]);
  assert.equal(calls[2][0], "js");
  assert.deepEqual(calls[3], ["config", "G-TEST", { ignore_referrer: true, send_page_view: false }]);
  assert.equal(calls.length, 4);
  assert.deepEqual(scripts(), ["https://www.googletagmanager.com/gtag/js?id=G-TEST"]);

  ga4.pageView?.(page("/a", "https://from.test/"));
  ga4.event?.("click", { place: "hero", send_to: "AW-OTHER" });
  assert.deepEqual(take(), [
    ["set", fields],
    ["event", "page_view", { ...fields, page_title: "/a", send_to: "G-TEST" }],
    ["event", "click", { ...fields, place: "hero", send_to: "G-TEST" }],
  ]);
});

test("広告が許されていない間、広告の成果は送られない", () => {
  assert.equal(sendAdsConversion({ send_to: "AW-TEST/signup" }, page("/a")), false);
  assert.deepEqual(take(), []);
});

test("広告が許されたら印を granted にして広告の ID を登録する。script は増えず、page_view は広告の ID だけへ。成果は起きた画面の URL で", () => {
  googleAds.start(page("/a", "https://other.test/"), { secretParams: [] });
  googleAds.pageView?.(page("/a", "https://other.test/"));
  assert.equal(sendAdsConversion({ send_to: "AW-TEST/buy", value: 100 }, page("/done", "https://a.test/a")), true);
  assert.deepEqual(take(), [
    ["consent", "update", ads("granted")],
    ["config", "AW-TEST", { send_page_view: false }],
    ["event", "page_view", { page_location: "https://a.test/a", page_referrer: "https://other.test/", page_title: "/a", send_to: "AW-TEST" }],
    ["event", "conversion", { page_location: "https://a.test/done", page_referrer: "https://a.test/a", page_title: "/done", send_to: "AW-TEST/buy", value: 100 }],
  ]);
  assert.equal(scripts().length, 1);
});

test("広告の取り消しは印を denied に戻し、成果も止まる。再開で granted に戻り、登録し直さない", () => {
  googleAds.stop();
  assert.equal(sendAdsConversion({ send_to: "AW-TEST/signup" }, page("/a")), false);
  googleAds.resume();
  assert.deepEqual(take(), [
    ["consent", "update", ads("denied")],
    ["consent", "update", ads("granted")],
  ]);
});

test("GA4 の取り消しは公式の止める印、再開で外す", () => {
  const flags = dom.window as unknown as Record<string, unknown>;
  ga4.stop();
  assert.equal(flags["ga-disable-G-TEST"], true);
  ga4.resume();
  assert.equal(flags["ga-disable-G-TEST"], false);
});
