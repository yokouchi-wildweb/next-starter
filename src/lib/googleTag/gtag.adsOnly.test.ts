// src/lib/googleTag/gtag.adsOnly.test.ts
// 広告の区分だけが許された時の検査(登録はタブに 1 回なので ./gtag.test.ts と別の file): 広告の ID で読み込み、GA4 の ID は登録しない
import { after, test } from "node:test";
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

after(() => dom.window.close());

test("広告の ID が無ければ script を読み込まない。在れば広告の ID だけを登録する", async () => {
  const { googleTagConfig } = await import("./config");
  const { tracker } = await import("./plugs/webTrackers/googleAds");
  Object.assign(googleTagConfig, { measurementId: "G-TEST", adsId: "" });
  assert.equal(tracker.isConfigured(), true, "GA4 のデータを広告に使ってよい印のために動く");
  tracker.start(page("/a"), { secretParams: [] });
  assert.deepEqual(take(), []);
  assert.deepEqual(scripts(), []);

  googleTagConfig.adsId = "AW-TEST";
  tracker.resume();
  const calls = take();
  assert.deepEqual(calls[0], ["consent", "default", ads("granted")]);
  assert.deepEqual(calls[1], ["set", { page_location: "https://a.test/a", page_referrer: "" }]);
  assert.deepEqual(calls[3], ["config", "AW-TEST", { send_page_view: false }]);
  assert.equal(calls.length, 4);
  assert.deepEqual(scripts(), ["https://www.googletagmanager.com/gtag/js?id=AW-TEST"]);
});
