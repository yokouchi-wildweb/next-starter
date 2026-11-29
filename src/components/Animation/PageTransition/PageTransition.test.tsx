// ページ遷移の演出 PageTransition の子の作り直しの検査(注文 126・127):
// - 子の key は包む layout の下の段(useSelectedLayoutSegments)。枠の外への移動(文書の道だけ変わる)では子を足さない
// - 枠の中の移動(段が変わる)では前の子が exit の間残り、新しい子が出る
// 実行: pnpm test src/components/Animation/PageTransition/PageTransition.test.tsx(tsx + jsdom + node:test のモジュールモック。CJS なので before() で import)
import { after, before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createElement as h, type ReactNode } from "react";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/mypage", pretendToBeVisual: true });
const g = globalThis as Record<string, unknown>;
for (const key of ["window", "document", "HTMLElement", "Node", "requestAnimationFrame", "cancelAnimationFrame", "getComputedStyle"]) {
  g[key] = key === "window" ? dom.window : (dom.window as unknown as Record<string, unknown>)[key];
}
g.IS_REACT_ACT_ENVIRONMENT = true;

// 包む layout の下の段と、文書全体の道(直しの前の形が読んでいた物)
const nav = { segments: [] as string[], pathname: "/mypage" };
mock.module("next/navigation", {
  namedExports: { useSelectedLayoutSegments: () => nav.segments, usePathname: () => nav.pathname },
});

let act: typeof import("react").act;
let createRoot: typeof import("react-dom/client").createRoot;
let PageTransition: typeof import("./index").PageTransition;
before(async () => {
  ({ act } = await import("react"));
  ({ createRoot } = await import("react-dom/client"));
  ({ PageTransition } = await import("./index"));
});
after(() => dom.window.close());

async function mount(content: string) {
  document.body.innerHTML = "";
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const render = (text: string) => act(async () => root.render(h(PageTransition, null, h("p", null, text) as ReactNode)));
  await render(content);
  const box = () => container.firstElementChild!;
  return {
    render,
    children: () => box().children.length,
    texts: () => [...box().querySelectorAll("p")].map((p) => p.textContent),
    unmount: () => act(async () => root.unmount()),
  };
}

test("枠の外への移動(文書の道だけ変わり段は同じ)では子を足さない: 戻っても本文は 1 つ", async () => {
  nav.segments = [];
  nav.pathname = "/mypage";
  const view = await mount("マイページ");
  assert.equal(view.children(), 1);
  // 離れる: 枠は <Activity> に隠れたまま残り、文書の道だけ / に変わる(段は枠の下なので同じ)
  nav.pathname = "/";
  await view.render("マイページ");
  assert.equal(view.children(), 1, "隠れた枠の中に新しい子が足されない");
  nav.pathname = "/mypage";
  await view.render("マイページ");
  assert.equal(view.children(), 1, "戻っても 1 つ");
  assert.deepEqual(view.texts(), ["マイページ"]);
  await view.unmount();
});

test("枠の中の移動(段が変わる)では前の子が exit の間残り、新しい子が出る", async () => {
  nav.segments = [];
  nav.pathname = "/mypage";
  const view = await mount("マイページ");
  nav.segments = ["other"];
  nav.pathname = "/mypage/other";
  await view.render("その他");
  assert.equal(view.children(), 2, "出ていく子と入る子");
  await view.unmount();
});
