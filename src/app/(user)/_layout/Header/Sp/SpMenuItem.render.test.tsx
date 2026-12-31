// SP のメニューの、子を持つ項目の検査(jsdom の上で描いて押す)。
// - 矢印は名前と aria-expanded を持つボタンで、押すと 1 回だけ開閉し、リンクには届かない
// - 見出しのリンクは今までどおり移動だけ(開閉しない)
// 実行: pnpm test "src/app/(user)/_layout/Header/Sp/SpMenuItem.render.test.tsx"
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { JSDOM } from "jsdom";
const dom = new JSDOM("<!doctype html><html><body></body></html>", { pretendToBeVisual: true, url: "https://example.com/" });
const g = globalThis as Record<string, unknown>;
g.window = dom.window;
g.self = dom.window;
g.document = dom.window.document;
g.HTMLElement = dom.window.HTMLElement;
g.SVGElement = dom.window.SVGElement;
g.Node = dom.window.Node;
g.Element = dom.window.Element;
g.getComputedStyle = dom.window.getComputedStyle;
g.requestAnimationFrame = dom.window.requestAnimationFrame;
g.cancelAnimationFrame = dom.window.cancelAnimationFrame;
g.IS_REACT_ACT_ENVIRONMENT = true;

let act: typeof import("react").act;
let createRoot: typeof import("react-dom/client").createRoot;
let SpMenuItem: typeof import("./SpMenuItem").SpMenuItem;
before(async () => {
  act = (await import("react")).act;
  createRoot = (await import("react-dom/client")).createRoot;
  SpMenuItem = (await import("./SpMenuItem")).SpMenuItem;
});
after(() => dom.window.close());

const click = (target: Element) =>
  act(() => {
    target.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
  });

test("矢印のボタンで開閉し(1 回押して 1 回)、リンクは移動だけで開閉しない", () => {
  let navigated = 0;
  const item = { key: "shop", label: "ショップ", href: "/shop", children: [{ key: "new", label: "新着", href: "/shop/new" }] };
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(createElement(SpMenuItem, { item, onNavigate: () => (navigated += 1) })));

  const arrow = host.querySelector("button")!;
  const link = host.querySelector('a[href="/shop"]')!;
  link.addEventListener("click", (event) => event.preventDefault()); // jsdom はページの移動を持たない
  assert.equal(arrow.getAttribute("aria-label"), "ショップのメニュー");
  assert.equal(arrow.getAttribute("aria-expanded"), "false");
  assert.equal(link.contains(arrow), false);
  assert.ok(arrow.querySelector("svg"));

  click(arrow.querySelector("svg")!);
  assert.equal(arrow.getAttribute("aria-expanded"), "true");
  assert.ok(host.querySelector('a[href="/shop/new"]'));
  click(arrow);
  assert.equal(arrow.getAttribute("aria-expanded"), "false");
  assert.equal(navigated, 0);

  click(link);
  assert.equal(navigated, 1);
  assert.equal(arrow.getAttribute("aria-expanded"), "false");

  // 行の余白(矢印でもリンクでもない所)は今までどおり開閉する
  click(arrow.parentElement!);
  assert.equal(arrow.getAttribute("aria-expanded"), "true");

  act(() => root.unmount());
  host.remove();
});
