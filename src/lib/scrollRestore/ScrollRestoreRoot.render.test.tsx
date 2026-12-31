// src/lib/scrollRestore/ScrollRestoreRoot.render.test.tsx
// ブラウザがサイトのデータの保存を止めている(sessionStorage を読むだけで SecurityError)時の検査(jsdom の上で描く):
// 画面の中身が残る・scroll と popstate で投げない・戻る・進むの目印は付く
// 実行: pnpm test src/lib/scrollRestore/ScrollRestoreRoot.render.test.tsx
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createElement, Fragment } from "react";
import { JSDOM, VirtualConsole } from "jsdom";

// 受け手の中の例外は jsdom がここへ流す
const listenerErrors: unknown[] = [];
const virtualConsole = new VirtualConsole();
virtualConsole.on("jsdomError", (error) => listenerErrors.push(error));
const dom = new JSDOM("<!doctype html><html><body></body></html>", { pretendToBeVisual: true, url: "https://example.com/", virtualConsole });
const g = globalThis as Record<string, unknown>;
g.window = dom.window;
g.document = dom.window.document;
g.IS_REACT_ACT_ENVIRONMENT = true;

let act: typeof import("react").act;
let createRoot: typeof import("react-dom/client").createRoot;
let ScrollRestoreRoot: typeof import("./ScrollRestoreRoot").ScrollRestoreRoot;
let isHistoryTraversal: typeof import("./entryKey").isHistoryTraversal;
before(async () => {
  act = (await import("react")).act;
  createRoot = (await import("react-dom/client")).createRoot;
  ScrollRestoreRoot = (await import("./ScrollRestoreRoot")).ScrollRestoreRoot;
  isHistoryTraversal = (await import("./entryKey")).isHistoryTraversal;
});
after(() => dom.window.close());

test("sessionStorage を読むと投げるブラウザでも画面は残り、位置を覚えないだけ", async () => {
  let reads = 0;
  Object.defineProperty(dom.window, "sessionStorage", {
    configurable: true,
    get() {
      reads += 1;
      throw new dom.window.DOMException("Access is denied for this document.", "SecurityError");
    },
  });
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);

  act(() => root.render(createElement(Fragment, null, createElement(ScrollRestoreRoot), createElement("p", null, "本文"))));
  assert.equal(reads, 1);
  assert.equal(host.textContent, "本文");

  assert.equal(isHistoryTraversal(), false);
  document.dispatchEvent(new dom.window.Event("scroll"));
  await new Promise((resolve) => dom.window.requestAnimationFrame(resolve));
  dom.window.dispatchEvent(new dom.window.Event("popstate"));
  assert.equal(isHistoryTraversal(), true);
  assert.deepEqual(listenerErrors, []);
  assert.equal(host.textContent, "本文");

  act(() => root.unmount());
  host.remove();
});
