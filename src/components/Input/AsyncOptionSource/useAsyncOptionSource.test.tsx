// src/components/Input/AsyncOptionSource/useAsyncOptionSource.test.tsx
// 選択肢の取得が失敗した時の文(jsdom の上でフックを動かす): 生の失敗は画面の文、サーバーの文はそのまま(一覧と検索の両方)
// 実行: pnpm test src/components/Input/AsyncOptionSource/useAsyncOptionSource.test.tsx
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { JSDOM } from "jsdom";

import { createHttpError, normalizeHttpError } from "@/lib/errors";

const dom = new JSDOM("<!doctype html><html><body></body></html>");
const g = globalThis as Record<string, unknown>;
g.window = dom.window;
g.document = dom.window.document;
g.IS_REACT_ACT_ENVIRONMENT = true;

type Source = ReturnType<typeof import("./useAsyncOptionSource").useAsyncOptionSource<string>>;

let act: typeof import("react").act;
let createRoot: typeof import("react-dom/client").createRoot;
let useAsyncOptionSource: typeof import("./useAsyncOptionSource").useAsyncOptionSource;
before(async () => {
  ({ act } = await import("react"));
  ({ createRoot } = await import("react-dom/client"));
  ({ useAsyncOptionSource } = await import("./useAsyncOptionSource"));
});
after(() => dom.window.close());

test("取得の失敗の文", async () => {
  let failure: unknown;
  const searchFn = async () => Promise.reject(failure);
  const toOption = (value: string) => ({ value, label: value });
  let latest: Source | null = null;
  const report = (value: Source) => {
    latest = value;
  };
  function Probe() {
    report(useAsyncOptionSource<string>({ searchFn, getOptionFromResult: toOption }));
    return null;
  }
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(createElement(Probe)));
  const source = () => latest as unknown as Source;

  const textsFor = async (error: unknown) => {
    failure = error;
    await act(async () => source().reset());
    const browse = source().browseState.errorMessage;
    await act(async () => source().setSearchQuery("a"));
    await act(async () => source().submitSearch());
    return [browse, source().searchState.errorMessage];
  };
  assert.deepEqual(await textsFor(new Error("Network Error")), ["読み込みに失敗しました", "検索に失敗しました"]);
  // client の service が自分の代わりの文で包んだ失敗も、画面の文にする
  assert.deepEqual(await textsFor(normalizeHttpError(new Error("x"), "リクエストに失敗しました")), ["読み込みに失敗しました", "検索に失敗しました"]);
  const told = "この検索は管理者だけが使えます";
  assert.deepEqual(await textsFor(createHttpError({ message: told })), [told, told]);
  await act(async () => root.unmount());
});
