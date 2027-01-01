// MediaUploaderMulti の初めの行の id の検査
// - 最初の描画は乱数を読まない(公開の画面のビルドの時に先に作る HTML が壊れるため。src/lib/screens/README.md の「Cache Components とこのリポ」)
// - 行の id は 1 つずつ違い、削除と並べ替えは押した行に効く。initialUrls が後から替わった行も同じ
// 実行: pnpm test src/lib/mediaInputSuite/components/initialRowIds.render.test.tsx
import { after, before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createElement as h } from "react";
import { JSDOM } from "jsdom";

import * as realStorage from "@/lib/storage";

import type { MediaUploaderMultiProps } from "./MediaUploaderMulti";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
for (const key of ["window", "document", "HTMLElement", "HTMLInputElement", "Node", "Event", "MouseEvent", "navigator", "getComputedStyle"]) {
  const value = key === "window" ? dom.window : (dom.window as unknown as Record<string, unknown>)[key];
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
}
const g = globalThis as Record<string, unknown>;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// 用途の方針の問い合わせ(通信)をしない
mock.module("@/lib/storage", { namedExports: { ...realStorage, usePurposeMetadata: () => "strip" } });

/** 並べ替えの格子は素の並びにして、渡った id と並べ替えの口だけを見る(つまんで動かす操作は dnd-kit の物) */
let grid: { ids: string[]; reorder: (ids: string[]) => void } = { ids: [], reorder: () => {} };
type FakeGridProps = { items: { id: string }[]; onReorder: (ids: string[]) => void; renderItem: (item: { id: string }, api: { isDragging: boolean }) => React.ReactNode };
mock.module("./MediaThumbGrid", {
  namedExports: {
    MediaThumbGrid: ({ items, onReorder, renderItem }: FakeGridProps) => {
      grid = { ids: items.map((item) => item.id), reorder: onReorder };
      return items.map((item) => h("div", { key: item.id }, renderItem(item, { isDragging: false })));
    },
  },
});

let act: typeof import("react").act;
let createRoot: typeof import("react-dom/client").createRoot;
let renderToString: typeof import("react-dom/server").renderToString;
let MediaUploaderMulti: typeof import("./MediaUploaderMulti").MediaUploaderMulti;
before(async () => {
  ({ act } = await import("react"));
  ({ createRoot } = await import("react-dom/client"));
  ({ renderToString } = await import("react-dom/server"));
  ({ MediaUploaderMulti } = await import("./MediaUploaderMulti"));
});
after(() => dom.window.close());

const urls = (...names: string[]) => names.map((name) => `https://files.test/${name}.png`);
const element = (props: Partial<MediaUploaderMultiProps>) =>
  h(MediaUploaderMulti, { purpose: "album.photo", guardUnsaved: false, onUrlsChange: () => {}, ...props } as MediaUploaderMultiProps);

async function mount(props: Partial<MediaUploaderMultiProps>) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(element(props)));
  return {
    rerender: (next: Partial<MediaUploaderMultiProps>) => act(async () => root.render(element(next))),
    remove: (index: number) =>
      act(async () => {
        const buttons = [...container.querySelectorAll("button")].filter((button) => button.textContent === "削除");
        buttons[index].click();
      }),
    unmount: () => act(async () => root.unmount()),
  };
}

test("最初の描画の id は、何度描いても同じ(乱数も時刻も混ざらない)で、1 つずつ違う", () => {
  const draw = () => {
    renderToString(element({ initialUrls: urls("a", "b", "c") }));
    return grid.ids;
  };
  const first = draw();
  assert.equal(new Set(first).size, 3);
  assert.deepEqual(draw(), first);
});

test("削除と並べ替えは、押した行に効く", async () => {
  const sent: string[][] = [];
  const view = await mount({ initialUrls: urls("a", "b", "c"), onUrlsChange: (next) => sent.push(next) });
  await view.remove(1);
  assert.deepEqual(sent.at(-1), urls("a", "c"));
  await act(async () => grid.reorder([...grid.ids].reverse()));
  assert.deepEqual(sent.at(-1), urls("c", "a"));
  await view.unmount();
});

test("initialUrls が後から替わった行も id が 1 つずつ違い、削除が押した行に効く", async () => {
  const sent: string[][] = [];
  const onUrlsChange = (next: string[]) => sent.push(next);
  const view = await mount({ initialUrls: urls("a"), onUrlsChange });
  await view.rerender({ initialUrls: urls("x", "y", "z"), onUrlsChange });
  assert.equal(new Set(grid.ids).size, 3);
  await view.remove(0);
  assert.deepEqual(sent.at(-1), urls("y", "z"));
  await view.unmount();
});
