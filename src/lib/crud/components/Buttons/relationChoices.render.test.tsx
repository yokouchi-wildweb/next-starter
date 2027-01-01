// 関連のボタンの選択肢の読み(useRelationChoices と RelationReloadButton)の検査(jsdom、axios の応答だけ差し替える)。
// - 読めるまでは押せない扱い(isLoading)、読めなかったら読み直しのボタン、押して読めたら選択肢になる
// - 読み直しもまた失敗したら、理由をトーストで出してボタンが残る
// 実行: pnpm test src/lib/crud/components/Buttons/relationChoices.render.test.tsx
import { after, before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createElement as h } from "react";
import { JSDOM } from "jsdom";
import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
const g = globalThis as Record<string, unknown>;
g.window = dom.window;
g.document = dom.window.document;
g.HTMLElement = dom.window.HTMLElement;
g.Node = dom.window.Node;
g.IS_REACT_ACT_ENVIRONMENT = true;

const toasts: string[] = [];
mock.module("@/lib/toast", { namedExports: { useToast: () => ({ showToast: (message: string) => void toasts.push(message) }) } });

let reply: { id: string; name: string }[] | null = null;
const adapterBefore = axios.defaults.adapter;
axios.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
  const base = { statusText: "", headers: {}, config };
  if (reply) return { ...base, data: reply, status: 200 };
  throw new AxiosError("Request failed", "ERR", config, null, { ...base, data: {}, status: 500 });
};

let act: typeof import("react").act;
let createRoot: typeof import("react-dom/client").createRoot;
let SWRConfig: typeof import("swr").SWRConfig;
let part: typeof import("./relationChoices");
before(async () => {
  ({ act } = await import("react"));
  ({ createRoot } = await import("react-dom/client"));
  ({ SWRConfig } = (await import("node:module")).createRequire(import.meta.url)("swr") as typeof import("swr"));
  part = await import("./relationChoices");
});
after(() => {
  axios.defaults.adapter = adapterBefore;
  dom.window.close();
});

test("読めるまで押せず、失敗は読み直しのボタン、読めたら選択肢になる", async () => {
  const states: string[] = [];
  const Probe = ({ report }: { report: (state: string) => void }) => {
    const choices = part.useRelationChoices("/api/tag");
    report(choices.isLoading ? "loading" : choices.error ? "failed" : "ready");
    if (choices.error) return h(part.RelationReloadButton, { choices, label: "タグ" });
    return h("p", null, choices.data?.map((row) => row.name).join());
  };
  const host = document.createElement("div");
  const root = createRoot(host);
  const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 20))));
  await act(async () =>
    root.render(
      h(SWRConfig, { value: { provider: () => new Map(), shouldRetryOnError: false } }, h(Probe, { report: (s: string) => void states.push(s) })),
    ),
  );
  await settle();
  assert.equal(states[0], "loading");
  assert.equal(states.at(-1), "failed");
  const button = () => host.querySelector("button") as HTMLButtonElement;
  assert.equal(button().textContent, "タグを再読み込み");
  assert.equal(button().title, "選択肢を取得できませんでした");

  await act(async () => button().click());
  await settle();
  assert.deepEqual(toasts, ["選択肢を取得できませんでした"]);
  assert.equal(button().disabled, false);

  reply = [{ id: "t1", name: "新着" }];
  await act(async () => button().click());
  await settle();
  assert.equal(states.at(-1), "ready");
  assert.equal(host.textContent, "新着");
  await act(async () => root.unmount());
});
