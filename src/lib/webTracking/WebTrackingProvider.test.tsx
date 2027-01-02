// src/lib/webTracking/WebTrackingProvider.test.tsx
//
// 根の部品の検査(jsdom。next/navigation は偽物): 最初の表示と URL の変化ごとに page_view が 1 回、
// 開発時の二重の実行(StrictMode)でも増えない、子の部品の効果で呼んだ trackEvent が失われない。
import { after, before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createElement, StrictMode, useEffect } from "react";
import { JSDOM } from "jsdom";

import type { WebTracker } from "./types";

const dom = new JSDOM("<!doctype html><html><head><title>題名</title></head><body></body></html>", { url: "https://a.test/a" });
const g = globalThis as Record<string, unknown>;
g.window = dom.window;
g.document = dom.window.document;
g.HTMLElement = dom.window.HTMLElement;
g.Node = dom.window.Node;
g.IS_REACT_ACT_ENVIRONMENT = true;

/** next/navigation の答え。字の形が window.location と違っても、数えるのは window.location の側 */
let url = { pathname: "/a", search: "" };
/** 移動: Next は部品の効果より先に window.location を書き替える */
const go = (href: string, next: { pathname: string; search: string }) => {
  dom.reconfigure({ url: `https://a.test${href}` });
  url = next;
};
mock.module("next/navigation", {
  namedExports: { usePathname: () => url.pathname, useSearchParams: () => new URLSearchParams(url.search) },
});

let act: typeof import("react").act;
let createRoot: typeof import("react-dom/client").createRoot;
let lib: typeof import("./index");
before(async () => {
  ({ act } = await import("react"));
  ({ createRoot } = await import("react-dom/client"));
  const { webTrackingConfig } = await import("./config");
  webTrackingConfig.measurement = "always";
  lib = await import("./index");
});
after(() => dom.window.close());

test("最初の表示と URL の変化ごとに 1 回、二重の実行でも増えない。最初の画面の事件は page_view の後に届く", async () => {
  const calls: string[] = [];
  const plug: WebTracker = {
    name: "fake",
    category: "measurement",
    isConfigured: () => true,
    start: () => void calls.push("start"),
    stop: () => void calls.push("stop"),
    resume: () => void calls.push("resume"),
    pageView: (page) => void calls.push(`page ${page.location} ${page.title}`),
    event: (name) => void calls.push(`event ${name}`),
  };
  let sent = false;
  function Child() {
    useEffect(() => {
      if (sent) return;
      sent = true;
      lib.trackEvent("view_entry");
    }, []);
    return null;
  }
  const root = createRoot(dom.window.document.createElement("div"));
  // 一覧は描くたびに新しい配列(結び目の生成物と同じ)
  const render = () =>
    act(async () =>
      root.render(createElement(StrictMode, null, createElement(lib.WebTrackingProvider, { webTrackers: [{ plug }] }, createElement(Child)))),
    );
  await render();
  await render();
  go("/a?p=2", { pathname: "/a", search: "p=2" });
  await render();
  go("/b", { pathname: "/b", search: "" });
  await render();
  assert.deepEqual(calls, [
    "start",
    "page https://a.test/a 題名",
    "event view_entry",
    "page https://a.test/a?p=2 題名",
    "page https://a.test/b 題名",
  ]);
  await act(async () => root.unmount());
});

test("移動の直後に子の効果が出した事件は新しい画面の page_view の後。URL の字の形の違いと # だけの変化では増えない", async () => {
  const calls: string[] = [];
  const plug: WebTracker = {
    name: "second",
    category: "measurement",
    isConfigured: () => true,
    start: () => {},
    stop: () => {},
    resume: () => {},
    pageView: (page) => void calls.push(`page ${page.path}`),
    event: (name) => void calls.push(`event ${name}`),
  };
  const Entry = ({ name }: { name: string }) => {
    useEffect(() => lib.trackEvent(name), [name]);
    return null;
  };
  // 根の layout と同じ並び: 画面の中身が先、解析の根の部品が後
  const root = createRoot(dom.window.document.createElement("div"));
  const render = (name: string) =>
    act(async () =>
      root.render([createElement(Entry, { key: "page", name }), createElement(lib.WebTrackingProvider, { key: "tracking", webTrackers: [{ plug }] })]),
    );
  go("/first", { pathname: "/first", search: "" });
  await render("view_first");
  go("/日本語?q=a%20b", { pathname: "/日本語", search: "q=a+b" });
  await render("view_second");
  // 同じ画面を、違う字の形と # で知らせる
  go("/日本語?q=a+b#top", { pathname: encodeURI("/日本語"), search: "q=a%20b" });
  await render("view_second");
  const second = `${encodeURI("/日本語")}?q=a+b`;
  assert.deepEqual(calls.filter((call) => call.startsWith("page")), ["page /first", `page ${second}`]);
  assert.ok(calls.indexOf("event view_second") > calls.indexOf(`page ${second}`), "事件は page_view の後");
  await act(async () => root.unmount());
});
