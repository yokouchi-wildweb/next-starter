// タブの列の横送りの箱(TabsScroller)の検査(jsdom。jsdom は幅を持たないので、箱とタブの位置は偽物)。
// - 選んだタブが見える範囲の外なら、列だけを横に送って中へ入れる(開いた時・値が替わった時・リンクのタブの aria-current)
// - タブと残す幅(24)が箱に入りきらなければ左端に合わせ、何度呼ばれても動かない
// - 見える所にあれば動かさない。scrollIntoView は呼ばない(モーダルやページまで動かすため)
// - 完成品のタブは min-w-0 と自前の横送りを持たない(名前より細く縮んで重なる)
// 実行: pnpm test src/components/Primitives/Tabs/Tabs.render.test.tsx
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement as h, type ReactElement } from "react";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { pretendToBeVisual: true });
const g = globalThis as Record<string, unknown>;
g.window = dom.window;
g.document = dom.window.document;
for (const name of ["HTMLElement", "Node", "Element", "MutationObserver", "Event", "CustomEvent", "MouseEvent", "KeyboardEvent", "FocusEvent"] as const) {
  g[name] = dom.window[name];
}
g.getComputedStyle = dom.window.getComputedStyle;
g.requestAnimationFrame = dom.window.requestAnimationFrame;
g.cancelAnimationFrame = dom.window.cancelAnimationFrame;
g.IS_REACT_ACT_ENVIRONMENT = true;

/** 箱の見える幅 200、タブは 1 つ 100(列の中の順で並ぶ。検査ごとに幅を変えられる)。送った分だけ左へずれる */
const BOX = 200;
let tabWidth = 100;
const proto = dom.window.HTMLElement.prototype;
const isBox = (el: Element) => el.getAttribute("data-slot") === "tabs-scroller";
Object.defineProperty(proto, "offsetWidth", { configurable: true, get(this: HTMLElement) { return isBox(this) ? BOX : tabWidth; } });
proto.getBoundingClientRect = function (this: HTMLElement) {
  if (isBox(this)) return { left: 0, right: BOX, width: BOX } as DOMRect;
  const box = this.closest("[data-slot=tabs-scroller]");
  const index = box ? [...box.querySelectorAll("[data-tab]")].indexOf(this) : 0;
  const left = index * tabWidth - (box?.scrollLeft ?? 0);
  return { left, right: left + tabWidth, width: tabWidth } as DOMRect;
};
let intoView = 0;
proto.scrollIntoView = () => void (intoView += 1);

let act: typeof import("react").act;
let createRoot: typeof import("react-dom/client").createRoot;
let T: typeof import("./index");
before(async () => {
  act = (await import("react")).act;
  createRoot = (await import("react-dom/client")).createRoot;
  T = await import("./index");
});
after(() => dom.window.close());

async function mount(first: ReactElement) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  const show = (el: ReactElement) => act(async () => root.render(el));
  await show(first);
  return {
    show,
    box: host.querySelector<HTMLElement>("[data-slot=tabs-scroller]")!,
    close: () => act(async () => { root.unmount(); host.remove(); }),
  };
}
const radix = (value: string) =>
  h(T.Tabs, { value }, h(T.TabsList, null, ...["a", "b", "c", "d"].map((v) => h(T.TabsTrigger, { key: v, value: v, "data-tab": "" } as never, v))));
const links = (current: number) =>
  h(T.TabsScroller, null, h("ul", null, ...[0, 1, 2, 3].map((i) => h("li", { key: i }, h("a", { "data-tab": "", "aria-current": i === current ? "page" : undefined }, i)))));

test("選んだタブが外なら列だけを送る: 開いた時と、値が替わった時(右へも左へも)", async () => {
  const view = await mount(radix("d"));
  assert.equal(view.box.scrollLeft, 224); // d の右端 400 - 200 + 残す幅 24
  await view.show(radix("a"));
  assert.ok(view.box.scrollLeft <= 0, String(view.box.scrollLeft));
  assert.equal(intoView, 0);
  await view.close();
});

test("見える所にあれば動かさない", async () => {
  const view = await mount(radix("a"));
  await view.show(radix("b"));
  assert.equal(view.box.scrollLeft, 0);
  await view.close();
});

for (const [name, width] of [["箱より広いタブ", 250], ["入るが余りが残す幅(24)より狭いタブ", 190]] as const) {
  test(`${name}は左端に合わせ、続けて呼ばれても動かない`, async (t) => {
    tabWidth = width;
    t.after(() => void (tabWidth = 100));
    const view = await mount(radix("c"));
    const left = width * 2; // c の左端 = 前の 2 つの幅
    assert.equal(view.box.scrollLeft, left);
    const active = view.box.querySelector("[data-state=active]")!;
    for (let call = 0; call < 2; call += 1) {
      await act(async () => active.setAttribute("data-state", "active")); // 印の変化 = もう一度寄せるきっかけ
      assert.equal(view.box.scrollLeft, left, `${call + 2} 回目`);
    }
    await view.show(radix("b"));
    assert.equal(view.box.scrollLeft, width, "左へ替わった時も左端");
    await view.close();
  });
}

test("リンクのタブ(aria-current)でも同じ", async () => {
  const view = await mount(links(0));
  assert.equal(view.box.scrollLeft, 0);
  await view.show(links(3));
  assert.equal(view.box.scrollLeft, 224);
  await view.close();
});

test("完成品のタブは縮む指定(min-w-0)と自前の横送りを持たない", () => {
  const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
  const tagOf = (source: string, open: string) => source.slice(source.indexOf(open), source.indexOf("\n", source.indexOf("className", source.indexOf(open)) + 160));
  for (const path of ["Overlays/TabbedModal.tsx", "Navigation/PageTab/SolidTabs.tsx", "Navigation/StateTabs/StateTabs.tsx"]) {
    const source = read(path);
    assert.doesNotMatch(source, /overflow-x-auto/, path);
    assert.doesNotMatch(tagOf(source, "<TabsTrigger"), /min-w-0/, path);
  }
  assert.doesNotMatch(tagOf(read("Navigation/PageTab/UnderlineTabs.tsx"), "<li "), /<li [^>]*min-w-0/);
});
