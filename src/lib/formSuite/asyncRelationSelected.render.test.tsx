// 検索つきの関連の欄(ConfiguredAsyncRelationField)の選択中の値の検査(jsdom の上で SWR・axios を本物のまま動かし、応答だけ差し替える)。
// - 名前を読む間も失敗の後も「選択してください」(未選択)と見せない。失敗は理由と再読み込み、再読み込みで名前になる
// - 無くなった項目は「見つからない項目」、値が無ければ聞かずに「選択してください」
// 実行: pnpm test src/lib/formSuite/asyncRelationSelected.render.test.tsx
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createElement as h, type ReactNode } from "react";
import { JSDOM } from "jsdom";
import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/", pretendToBeVisual: true });
const g = globalThis as Record<string, unknown>;
for (const key of ["window", "document", "HTMLElement", "HTMLInputElement", "Node", "Event", "navigator", "getComputedStyle"]) {
  const value = key === "window" ? dom.window : (dom.window as unknown as Record<string, unknown>)[key];
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
}
g.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
g.IS_REACT_ACT_ENVIRONMENT = true;

/** 応答: 行の配列 = 200、数 = その status の失敗 */
let reply: { id: string; name: string }[] | number = [];
let requests = 0;
const adapterBefore = axios.defaults.adapter;
axios.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
  requests += 1;
  const base = { statusText: "", headers: {}, config };
  if (Array.isArray(reply)) return { ...base, data: { results: reply, total: reply.length }, status: 200 };
  throw new AxiosError("Request failed", "ERR", config, null, { ...base, data: {}, status: reply });
};

let act: typeof import("react").act;
let createRoot: typeof import("react-dom/client").createRoot;
let SWRConfig: typeof import("swr").SWRConfig;
let useForm: typeof import("react-hook-form").useForm;
let NavigationPortProvider: typeof import("@/components/Navigation/NavigationPort").NavigationPortProvider;
let suite: typeof import("./index");
before(async () => {
  ({ act } = await import("react"));
  ({ createRoot } = await import("react-dom/client"));
  ({ SWRConfig } = (await import("node:module")).createRequire(import.meta.url)("swr") as typeof import("swr"));
  ({ useForm } = await import("react-hook-form"));
  suite = await import("./index");
  ({ NavigationPortProvider } = await import("@/components/Navigation/NavigationPort"));
});
after(() => {
  axios.defaults.adapter = adapterBefore;
  dom.window.close();
});

const mount = async (formInput: "asyncCombobox" | "asyncMultiSelect", value: string | string[]) => {
  requests = 0;
  const container = document.createElement("div");
  const root = createRoot(container);
  const Form = (): ReactNode => {
    const methods = useForm({ defaultValues: { shop_id: value } });
    const baseFields = [{ name: "shop_id", label: "店", formInput, asyncApiPath: "/api/shop", asyncLabelField: "name" }] as never;
    return h(suite.AppForm, {
      methods,
      onSubmit: async () => {},
      children: h(suite.FieldRenderer, { control: methods.control, methods, baseFields } as never),
    } as never);
  };
  const noop = () => {};
  const port = {
    router: { push: noop, replace: noop, back: noop, forward: noop, refresh: noop, prefetch: noop },
    judgeLink: () => undefined,
    linkAttributes: {},
    createUnsavedSource: () => ({ set: noop, dispose: noop }),
  };
  await act(async () =>
    root.render(h(SWRConfig, { value: { provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false } }, h(NavigationPortProvider, { value: port, children: h(Form) }))),
  );
  const first = container.textContent ?? "";
  const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 20))));
  await settle();
  return {
    first,
    text: () => container.textContent ?? "",
    reload: async () => {
      await act(async () => [...container.querySelectorAll("button")].find((b) => b.textContent === "再読み込み")!.click());
      await settle();
    },
    unmount: () => act(async () => root.unmount()),
  };
};

test("1 件: 失敗は理由と再読み込み、再読み込みで名前になる。未選択とは見せない", async () => {
  reply = 500;
  const field = await mount("asyncCombobox", "s1");
  assert.doesNotMatch(field.first, /選択してください/);
  assert.match(field.text(), /選択中（名前を取得できませんでした）/);
  assert.match(field.text(), /選択中の項目の名前を取得できませんでした/);
  reply = [{ id: "s1", name: "本店" }];
  await field.reload();
  assert.match(field.text(), /本店/);
  assert.doesNotMatch(field.text(), /取得できませんでした|選択してください/);
  await field.unmount();
});

test("1 件: 無くなった項目は見つからないと出し、値が無ければ聞かない", async () => {
  reply = [];
  const gone = await mount("asyncCombobox", "s9");
  assert.match(gone.text(), /見つからない項目/);
  await gone.unmount();
  const none = await mount("asyncCombobox", "");
  assert.equal(requests, 0);
  await none.unmount();
});

test("複数: 失敗は理由と再読み込み、読めた後は聞き直さない", async () => {
  reply = 500;
  const field = await mount("asyncMultiSelect", ["s1", "s2"]);
  assert.match(field.text(), /選択中の項目の名前を取得できませんでした/);
  reply = [{ id: "s1", name: "本店" }, { id: "s2", name: "支店" }];
  await field.reload();
  assert.doesNotMatch(field.text(), /取得できませんでした/);
  assert.equal(requests, 2);
  await field.unmount();
});
