// 離れたら外す包み(D137・D140・D145・D151): <Activity> で隠すと中身を外し、表に出すと作り直す。
// - 隠すと中身の DOM も body への portal も無い / 表に出すと state は初めの値 / 最初の描画と server の文字列に中身が入る
// - StrictMode の二度の effect でも中身は出たまま / id が変わったら前の id の state が出ない(D145)
// 実行: pnpm test src/app/_layout/LeaveRemount.test.tsx(tsx + jsdom。CJS なので before() で import)
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createElement as h, useEffect, useState, type ReactNode } from "react";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
const g = globalThis as Record<string, unknown>;
for (const key of ["window", "document", "HTMLElement", "Node"]) {
  g[key] = key === "window" ? dom.window : (dom.window as unknown as Record<string, unknown>)[key];
}
g.IS_REACT_ACT_ENVIRONMENT = true;

let React: typeof import("react");
let act: typeof import("react").act;
let createRoot: typeof import("react-dom/client").createRoot;
let createPortal: typeof import("react-dom").createPortal;
let renderToString: typeof import("react-dom/server").renderToString;
let LeaveRemount: typeof import("./LeaveRemount").LeaveRemount;
before(async () => {
  React = await import("react");
  ({ act } = React);
  ({ createRoot } = await import("react-dom/client"));
  ({ createPortal } = await import("react-dom"));
  ({ renderToString } = await import("react-dom/server"));
  ({ LeaveRemount } = await import("./LeaveRemount"));
});
after(() => dom.window.close());

/** 押すと数が増える子(state が残るかを見る)。portal も 1 つ body へ出す */
let bump: (() => void) | null = null;
function Counter({ label, portal = false }: { label: string; portal?: boolean }) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    bump = () => setCount((n) => n + 1);
  });
  return h(
    "div",
    { "data-testid": "counter" },
    `${label}:${count}`,
    portal ? createPortal(h("div", { "data-testid": "portal" }, "overlay"), document.body) : null,
  );
}

const Activity = () => (React as unknown as { Activity: (props: { mode: "visible" | "hidden"; children?: ReactNode }) => ReactNode }).Activity;

async function mount(node: ReactNode, strict = false) {
  document.body.innerHTML = "";
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const wrap = (child: ReactNode) => (strict ? h(React.StrictMode, null, child) : child);
  await act(async () => root.render(wrap(node)));
  return {
    root,
    rerender: (next: ReactNode) => act(async () => root.render(wrap(next))),
    text: () => document.querySelector('[data-testid="counter"]')?.textContent ?? null,
    portal: () => document.querySelector('[data-testid="portal"]'),
  };
}

const page = (mode: "visible" | "hidden", label = "a") => h(Activity(), { mode }, h(LeaveRemount, null, h(Counter, { label, portal: true })));

test("隠すと中身の DOM と body への portal が無く、表に出すと state は初めの値で作り直す", async () => {
  const view = await mount(page("visible"));
  assert.equal(view.text(), "a:0");
  await act(async () => bump!());
  assert.equal(view.text(), "a:1");
  assert.ok(view.portal());
  await view.rerender(page("hidden"));
  assert.equal(view.text(), null, "隠すと中身が無い");
  assert.equal(view.portal(), null, "portal も消える");
  await view.rerender(page("visible"));
  assert.equal(view.text(), "a:0", "前の state(1)は残らない");
  assert.ok(view.portal());
  await act(async () => view.root.unmount());
});

test("最初の描画と server の文字列に中身が入る(初めの値は出ている)", async () => {
  const html = renderToString(h(LeaveRemount, null, h("p", null, "本文")));
  assert.match(html, /本文/);
  const view = await mount(h(LeaveRemount, null, h(Counter, { label: "first" })));
  assert.equal(view.text(), "first:0");
  await act(async () => view.root.unmount());
});

test("StrictMode の二度の effect でも中身は出たまま", async () => {
  const view = await mount(page("visible"), true);
  assert.equal(view.text(), "a:0");
  await act(async () => view.root.unmount());
});

test("id が変わったら前の id の state が出ない(D145: 包みの下で鍵の違う画面に替わる)", async () => {
  const screen = (id: string) => h(Activity(), { mode: "visible" }, h(LeaveRemount, null, h(Counter, { key: id, label: id })));
  const view = await mount(screen("1"));
  await act(async () => bump!());
  assert.equal(view.text(), "1:1");
  await view.rerender(screen("2"));
  assert.equal(view.text(), "2:0", "別の id では前の id の値が出ない");
  await act(async () => view.root.unmount());
});
