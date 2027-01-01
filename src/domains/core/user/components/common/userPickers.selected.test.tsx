// 利用者を選ぶ部品(UserAsyncCombobox / UserAsyncMultiSelect)の選択中の値の検査(jsdom の上で SWR・axios を本物のまま動かし、応答だけ差し替える)。
// - 読み込み中 = 骨組み、失敗 = 文 + 理由 + 再読み込み、消えた利用者 = 見つからない項目、読めた = 名前。どれも未選択とは見せない
// - 名前は value から読む(initialId / initialIds なし)。候補の一覧で見えた人は聞き直さない。「すべて」の値と未選択は聞かない
// 実行: pnpm test src/domains/core/user/components/common/userPickers.selected.test.tsx
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createElement as h, useState, type ReactNode } from "react";
import { JSDOM } from "jsdom";
import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/", pretendToBeVisual: true });
const g = globalThis as Record<string, unknown>;
for (const key of [
  "window", "document", "HTMLElement", "HTMLInputElement", "HTMLButtonElement", "Element", "DocumentFragment", "Node", "NodeFilter",
  "Event", "CustomEvent", "MouseEvent", "MutationObserver", "navigator", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame",
]) {
  const value = key === "window" ? dom.window : (dom.window as unknown as Record<string, unknown>)[key];
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
}
g.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
dom.window.Element.prototype.scrollIntoView = () => {};
g.IS_REACT_ACT_ENVIRONMENT = true;

type Row = { id: string; name: string };
const ANN: Row = { id: "u1", name: "安藤" };
const BEN: Row = { id: "u2", name: "馬場" };

/** 応答: 行の配列 = 200、数 = その status の失敗、"wait" = 返さない */
let reply: Row[] | number | "wait" = [];
/** id で名前を聞いた要求(候補の一覧の要求は数えない) */
let nameRequests: string[][] = [];
const adapterBefore = axios.defaults.adapter;
axios.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
  const where = config.params?.where ? (JSON.parse(config.params.where) as { field?: string; value?: string[] }) : null;
  if (where?.field === "id") nameRequests.push(where.value ?? []);
  const base = { statusText: "", headers: {}, config };
  if (reply === "wait") return new Promise<never>(() => {});
  if (typeof reply === "number") throw new AxiosError("Request failed", "ERR", config, null, { ...base, data: {}, status: reply });
  const results = where?.field === "id" ? reply.filter((row) => where.value?.includes(row.id)) : reply;
  return { ...base, data: { results, total: results.length }, status: 200 };
};

let act: typeof import("react").act;
let createRoot: typeof import("react-dom/client").createRoot;
let SWRConfig: typeof import("swr").SWRConfig;
let UserAsyncCombobox: typeof import("./UserAsyncCombobox").UserAsyncCombobox;
let UserAsyncMultiSelect: typeof import("./UserAsyncMultiSelect").UserAsyncMultiSelect;
before(async () => {
  ({ act } = await import("react"));
  ({ createRoot } = await import("react-dom/client"));
  ({ SWRConfig } = (await import("node:module")).createRequire(import.meta.url)("swr") as typeof import("swr"));
  ({ UserAsyncCombobox } = await import("./UserAsyncCombobox"));
  ({ UserAsyncMultiSelect } = await import("./UserAsyncMultiSelect"));
});
after(() => {
  axios.defaults.adapter = adapterBefore;
  dom.window.close();
});

const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 20))));

const mount = async (element: ReactNode) => {
  nameRequests = [];
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  await act(async () =>
    root.render(h(SWRConfig, { value: { provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false } }, element)),
  );
  await settle();
  const click = async (find: (el: Element) => boolean) => {
    const target = [...document.querySelectorAll("button, [role=option], [role=tab]")].find(find);
    assert.ok(target, "押す物が無い");
    await act(async () => {
      target.dispatchEvent(new dom.window.MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
      (target as HTMLElement).click();
    });
    await settle();
  };
  return {
    text: () => document.body.textContent ?? "",
    hasSkeleton: () => container.querySelector('[class*="animate-"]') !== null,
    click,
    unmount: async () => {
      await act(async () => root.unmount());
      container.remove();
    },
  };
};

const one = (props: Record<string, unknown>) => h(UserAsyncCombobox, { onChange: () => {}, ...props } as never);
const many = (value: string[]) => h(UserAsyncMultiSelect, { value, onChange: () => {} });
const PLACEHOLDER = /ユーザーを検索して選択/;
const openSelectedTab = async (view: Awaited<ReturnType<typeof mount>>) => {
  await view.click((el) => el.getAttribute("aria-haspopup") === "dialog");
  await view.click((el) => el.getAttribute("role") === "tab" && /選択済み/.test(el.textContent ?? ""));
};

test("1 件: 読み込み中は骨組み、読めたら名前(initialId なし)", async () => {
  reply = "wait";
  const waiting = await mount(one({ value: "u1" }));
  assert.ok(waiting.hasSkeleton());
  assert.doesNotMatch(waiting.text(), /ユーザーを検索して選択|選択中|再読み込み/);
  await waiting.unmount();
  reply = [ANN, BEN];
  const read = await mount(one({ value: "u1" }));
  assert.match(read.text(), /安藤/);
  assert.ok(!read.hasSkeleton());
  assert.deepEqual(nameRequests, [["u1"]]);
  await read.unmount();
});

test("1 件: 失敗は文と理由と再読み込み、再読み込みで名前になる", async () => {
  reply = 500;
  const view = await mount(one({ value: "u1", initialId: "u1" }));
  assert.match(view.text(), /選択中（名前を取得できませんでした）/);
  assert.match(view.text(), /選択中の項目の名前を取得できませんでした/);
  assert.doesNotMatch(view.text(), PLACEHOLDER);
  reply = [ANN];
  await view.click((el) => el.textContent === "再読み込み");
  assert.match(view.text(), /安藤/);
  assert.doesNotMatch(view.text(), /取得できませんでした/);
  await view.unmount();
});

test("1 件: 消えた利用者は見つからない項目、未選択と「すべて」は聞かない", async () => {
  reply = [];
  const gone = await mount(one({ value: "u9", initialId: "u9" }));
  assert.match(gone.text(), /選択中（見つからない項目）/);
  assert.ok(!gone.hasSkeleton());
  await gone.unmount();
  const none = await mount(one({ value: null }));
  assert.match(none.text(), PLACEHOLDER);
  assert.deepEqual(nameRequests, []);
  await none.unmount();
  const all = await mount(one({ value: "all", allOption: { value: "all", label: "全員" } }));
  assert.match(all.text(), /全員/);
  assert.deepEqual(nameRequests, []);
  await all.unmount();
});

test("1 件: 候補の一覧から選んだ人は聞き直さない", async () => {
  reply = [ANN, BEN];
  const Form = () => {
    const [value, setValue] = useState<string | null>(null);
    return one({ value, onChange: (next: string | null) => setValue(next) }) as never;
  };
  const view = await mount(h(Form));
  await view.click((el) => el.getAttribute("aria-haspopup") === "dialog" || el.getAttribute("role") === "combobox");
  await view.click((el) => el.getAttribute("role") === "option" && /馬場/.test(el.textContent ?? ""));
  assert.match(view.text(), /馬場/);
  assert.deepEqual(nameRequests, []);
  await view.unmount();
});

test("複数: 読めた人は名前、消えた人は見つからない項目(initialIds なし)", async () => {
  reply = [ANN];
  const view = await mount(many(["u1", "u9"]));
  await openSelectedTab(view);
  assert.match(view.text(), /安藤/);
  assert.match(view.text(), /選択中（見つからない項目）/);
  await view.unmount();
});

test("複数: 失敗は理由と再読み込み、再読み込みで名前になる", async () => {
  reply = 500;
  const view = await mount(many(["u1", "u2"]));
  assert.match(view.text(), /選択中の項目の名前を取得できませんでした/);
  reply = [ANN, BEN];
  await view.click((el) => el.textContent === "再読み込み");
  assert.doesNotMatch(view.text(), /取得できませんでした/);
  await openSelectedTab(view);
  assert.match(view.text(), /安藤[\s\S]*馬場/);
  await view.unmount();
});

test("複数: 多い人数は 100 人ずつ聞く", async () => {
  reply = [];
  const view = await mount(many(Array.from({ length: 250 }, (_, index) => `x${index}`)));
  assert.deepEqual(nameRequests.map((ids) => ids.length), [100, 100, 50]);
  await view.unmount();
});
