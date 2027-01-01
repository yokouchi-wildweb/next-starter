// 関連の選択肢(useRelationOptions → FieldRenderer)を読めなかった時の検査(jsdom の上で SWR・axios を本物のまま動かし、応答だけ差し替える)。
// - 失敗した欄だけが理由と再読み込みになり、ほかの欄は選べる。再読み込みで直る。フォームは骨組みに戻らない
// - 必須の欄は空のまま送れず、任意の欄は保存済みの値のまま送れる
// - 403 は今までどおり空の選択肢、読めた後の失敗では選択肢が残る
// 実行: pnpm test src/lib/formSuite/relationOptionsFailure.render.test.tsx
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createElement as h, type ReactNode } from "react";
import { JSDOM } from "jsdom";
import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";
import { z } from "zod";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
const g = globalThis as Record<string, unknown>;
for (const key of ["window", "document", "HTMLElement", "HTMLInputElement", "Node", "Event", "navigator", "getComputedStyle"]) {
  const value = key === "window" ? dom.window : (dom.window as unknown as Record<string, unknown>)[key];
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
}
g.IS_REACT_ACT_ENVIRONMENT = true;

// 住所ごとの応答: 配列 = 200、数 = その status の失敗
const replies: Record<string, { id: string; name: string }[] | number> = {};
const adapterBefore = axios.defaults.adapter;
axios.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
  const reply = replies[config.url ?? ""];
  const base = { statusText: "", headers: {}, config };
  if (Array.isArray(reply)) return { ...base, data: reply, status: 200 };
  throw new AxiosError("Request failed", "ERR", config, null, { ...base, data: {}, status: reply ?? 500 });
};

let act: typeof import("react").act;
let createRoot: typeof import("react-dom/client").createRoot;
let SWRConfig: typeof import("swr").SWRConfig;
let useForm: typeof import("react-hook-form").useForm;
let zodResolver: typeof import("@hookform/resolvers/zod").zodResolver;
let suite: typeof import("./index");
let NavigationPortProvider: typeof import("@/components/Navigation/NavigationPort").NavigationPortProvider;
before(async () => {
  ({ act } = await import("react"));
  ({ createRoot } = await import("react-dom/client"));
  // フックが読むのと同じ写し(CJS)の swr を使う
  ({ SWRConfig } = (await import("node:module")).createRequire(import.meta.url)("swr") as typeof import("swr"));
  ({ useForm } = await import("react-hook-form"));
  ({ zodResolver } = await import("@hookform/resolvers/zod"));
  suite = await import("./index");
  ({ NavigationPortProvider } = await import("@/components/Navigation/NavigationPort"));
});
after(() => {
  axios.defaults.adapter = adapterBefore;
  dom.window.close();
});

const relation = (domain: string, label: string, required: boolean) => ({
  domain, label, required, fieldName: `${domain}_id`, fieldType: "uuid", relationType: "belongsTo", formInput: "radio",
});
const source = { relations: [relation("genre", "ジャンル", true), relation("shop", "店", false)] } as unknown as Parameters<
  typeof suite.useRelationOptions
>[0];

type Values = { genre_id: string; shop_id: string };
const schema = z.object({ genre_id: z.string().min(1, "ジャンルは必須です"), shop_id: z.string() });

const mount = async (defaultValues: Values, fallback: Record<string, unknown> = {}) => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const sent: Values[] = [];
  const pending: boolean[] = [];
  const reloads: { current: () => void } = { current: () => {} };
  const noop = () => {};
  const Form = ({ onPending, onReload }: { onPending: (value: boolean) => void; onReload: (reload: () => void) => void }): ReactNode => {
    const methods = useForm<Values>({ resolver: zodResolver(schema), defaultValues });
    const { insertBefore, isLoading, reload } = suite.useRelationOptions(source);
    onPending(isLoading);
    onReload(reload);
    return h(suite.AppForm<Values>, {
      methods,
      onSubmit: async (values: Values) => void sent.push(values),
      children: h(suite.FieldRenderer<Values>, { control: methods.control, methods, insertBefore }),
    });
  };
  const port = {
    router: { push: noop, replace: noop, back: noop, forward: noop, refresh: noop, prefetch: noop },
    judgeLink: () => undefined,
    linkAttributes: {},
    createUnsavedSource: () => ({ set: noop, dispose: noop }),
  };
  const form = h(Form, {
    onPending: (value: boolean) => void pending.push(value),
    onReload: (reload: () => void) => void (reloads.current = reload),
  });
  await act(async () =>
    root.render(
      h(
        SWRConfig,
        { value: { provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false, fallback } },
        h(NavigationPortProvider, { value: port, children: form }),
      ),
    ),
  );
  const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 20))));
  await settle();
  return {
    sent,
    pending,
    settle,
    text: () => container.textContent ?? "",
    reloadButton: () => [...container.querySelectorAll("button")].find((b) => b.textContent === "再読み込み"),
    reload: () => act(async () => reloads.current()),
    submit: async () => {
      await act(async () => void container.querySelector("form")!.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true })));
      await settle();
    },
    unmount: () => act(async () => root.unmount()),
  };
};

const GENRES = [{ id: "g1", name: "ロック" }];
const SHOPS = [{ id: "s1", name: "本店" }];

test("必須の関連の失敗: その欄だけ理由を出し、空では送れない。再読み込みで選べるようになる", async () => {
  Object.assign(replies, { "/api/genre": 500, "/api/shop": SHOPS });
  const form = await mount({ genre_id: "", shop_id: "s1" });
  assert.match(form.text(), /ジャンルの選択肢を取得できませんでした/);
  assert.doesNotMatch(form.text(), /店の選択肢を/);
  assert.match(form.text(), /本店/);
  await form.submit();
  assert.equal(form.sent.length, 0);
  assert.match(form.text(), /ジャンルは必須です/);

  replies["/api/genre"] = GENRES;
  form.pending.length = 0;
  await act(async () => form.reloadButton()!.click());
  await form.settle();
  assert.match(form.text(), /ロック/);
  assert.equal(form.reloadButton(), undefined);
  assert.ok(form.pending.every((value) => !value), "読み直しの間にフォームを骨組みに戻さない");
  await form.unmount();
});

test("任意の関連の失敗: 保存済みの値のまま送れる", async () => {
  Object.assign(replies, { "/api/genre": GENRES, "/api/shop": 500 });
  const form = await mount({ genre_id: "g1", shop_id: "s1" });
  assert.match(form.text(), /店の選択肢を取得できませんでした/);
  await form.submit();
  assert.deepEqual(form.sent, [{ genre_id: "g1", shop_id: "s1" }]);
  await form.unmount();
});

test("次の失敗が別の関連でも、読めた選択肢は残る", async () => {
  Object.assign(replies, { "/api/genre": GENRES, "/api/shop": 500 });
  const form = await mount({ genre_id: "", shop_id: "" });
  Object.assign(replies, { "/api/genre": 500, "/api/shop": SHOPS });
  await form.reload();
  await form.settle();
  assert.match(form.text(), /ロック/);
  assert.match(form.text(), /本店/);
  assert.equal(form.reloadButton(), undefined);
  await form.unmount();
});

test("SSR の先読みの後の失敗では選択肢が残り、403 は空の選択肢(理由を出さない)", async () => {
  Object.assign(replies, { "/api/genre": 500, "/api/shop": 500 });
  const kept = await mount({ genre_id: "", shop_id: "" }, { "relationOptions:genre,shop": { genre: GENRES, shop: SHOPS } });
  assert.match(kept.text(), /ロック/);
  assert.equal(kept.reloadButton(), undefined);
  await kept.unmount();

  Object.assign(replies, { "/api/genre": GENRES, "/api/shop": 403 });
  const denied = await mount({ genre_id: "", shop_id: "" });
  assert.match(denied.text(), /ロック/);
  assert.equal(denied.reloadButton(), undefined);
  await denied.unmount();
});
