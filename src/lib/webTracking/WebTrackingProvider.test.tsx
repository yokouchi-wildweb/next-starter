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

let url = { pathname: "/a", search: "" };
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
  url = { pathname: "/a", search: "p=2" };
  await render();
  url = { pathname: "/b", search: "" };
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
