// 戻る・進むの時だけの使い回し(D160)の検査: 戻る・進むで入った時は同じ履歴の項目・同じ条件の読み込み済みの状態で描き、初回の取得をしない。
// リンクで入った時・条件の違う一覧・enabled=false・取得の誤りの後は今のまま取る。履歴の項目の目印は @/lib/scrollRestore(popstate で記す)
// 実行: pnpm test src/hooks/useInfiniteScrollQuery.back.test.tsx(tsx + node:test。jsdom の上でフックと ScrollRestoreRoot を描く)
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createElement, Fragment, StrictMode } from "react";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/list", pretendToBeVisual: true });
const g = globalThis as Record<string, unknown>;
for (const key of ["window", "document", "HTMLElement", "Node", "sessionStorage", "requestAnimationFrame", "cancelAnimationFrame", "PopStateEvent"]) {
  g[key] = key === "window" ? dom.window : (dom.window as unknown as Record<string, unknown>)[key];
}
g.IS_REACT_ACT_ENVIRONMENT = true;
g.IntersectionObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
// 履歴の項目の目印(navigation.currentEntry.key)を試しが動かす
const navigation = { currentEntry: { key: "entry-list" } };
(dom.window as unknown as { navigation: unknown }).navigation = navigation;

type Query = ReturnType<typeof import("./useInfiniteScrollQuery").useInfiniteScrollQuery<string, { q: string }>>;

let act: typeof import("react").act;
let createRoot: typeof import("react-dom/client").createRoot;
let useInfiniteScrollQuery: typeof import("./useInfiniteScrollQuery").useInfiniteScrollQuery;
let ScrollRestoreRoot: typeof import("@/lib/scrollRestore").ScrollRestoreRoot;
before(async () => {
  ({ act } = await import("react"));
  ({ createRoot } = await import("react-dom/client"));
  ({ useInfiniteScrollQuery } = await import("./useInfiniteScrollQuery"));
  ({ ScrollRestoreRoot } = await import("@/lib/scrollRestore"));
});
after(() => dom.window.close());

const LIMIT = 2;
const ROWS = ["a", "b", "c", "d", "e", "f", "g"];

/** offset の fetcher。呼ばれた page を記録する。failOnCall 回目(1 始まり)だけ失敗 */
const offsetFetcher = (failOnCall = 0) => {
  const pages: number[] = [];
  const fetcher = async ({ page, limit }: { page: number; limit: number; q: string }) => {
    pages.push(page);
    if (pages.length === failOnCall) throw new Error("network");
    return { results: ROWS.slice((page - 1) * limit, page * limit), total: ROWS.length };
  };
  return { fetcher, pages };
};

/** ScrollRestoreRoot と一覧を 1 つ描く(画面の作り直し = mount し直し) */
const mount = async (fetcher: ReturnType<typeof offsetFetcher>["fetcher"], options: { q?: string; enabled?: boolean; strict?: boolean } = {}) => {
  const latestRef: { current: Query | null } = { current: null };
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const Probe = () => {
    latestRef.current = useInfiniteScrollQuery<string, { q: string }>({
      fetcher: fetcher as never,
      limit: LIMIT,
      params: { q: options.q ?? "all" },
      enabled: options.enabled ?? true,
    });
    return null;
  };
  await act(async () => {
    const tree = createElement(Fragment, null, createElement(ScrollRestoreRoot), createElement(Probe));
    root.render(options.strict ? createElement(StrictMode, null, tree) : tree);
  });
  return { query: () => latestRef.current!, unmount: () => act(async () => root.unmount()) };
};

/** リンクで別の項目へ移る(popstate なし) */
const linkTo = (key: string) => {
  navigation.currentEntry.key = key;
};

/** 戻る・進むで key の項目へ(popstate を出す: ScrollRestoreRoot が mount している間に) */
const traverseTo = async (key: string) => {
  const holder = createRoot(document.createElement("div"));
  await act(async () => holder.render(createElement(ScrollRestoreRoot)));
  navigation.currentEntry.key = key;
  await act(async () => {
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await act(async () => holder.unmount());
};

test("戻る・進むで入った時は読み込み済みの全部と続きの位置で描き、初回の取得をしない", async () => {
  linkTo("entry-1");
  const first = offsetFetcher();
  const view = await mount(first.fetcher);
  await act(async () => view.query().loadMore());
  assert.deepEqual(view.query().items, ["a", "b", "c", "d"]);
  await view.unmount();

  linkTo("entry-2");
  await traverseTo("entry-1");
  const back = offsetFetcher();
  const again = await mount(back.fetcher);
  assert.deepEqual(again.query().items, ["a", "b", "c", "d"]);
  assert.deepEqual(back.pages, [], "初回の取得をしない");
  assert.equal(again.query().nextPage, 3);
  assert.equal(again.query().isInitialLoading, false);
  await act(async () => again.query().loadMore());
  assert.deepEqual(back.pages, [3], "続きは覚えた位置から");
  assert.deepEqual(again.query().items, ["a", "b", "c", "d", "e", "f"]);
  await again.unmount();
});

test("リンクで入った時は今のまま 1 ページ目から読む(同じ項目の覚えがあっても)", async () => {
  linkTo("entry-3");
  const first = offsetFetcher();
  const view = await mount(first.fetcher);
  await act(async () => view.query().loadMore());
  await view.unmount();

  linkTo("entry-3"); // 同じ鍵に戻っても popstate が無ければ戻りでない
  const fresh = offsetFetcher();
  const again = await mount(fresh.fetcher);
  assert.deepEqual(fresh.pages, [1]);
  assert.deepEqual(again.query().items, ["a", "b"]);
  await again.unmount();
});

test("条件の違う一覧・enabled=false は覚えを使わない", async () => {
  linkTo("entry-4");
  const first = offsetFetcher();
  const view = await mount(first.fetcher, { q: "x" });
  await act(async () => view.query().loadMore());
  await view.unmount();

  await traverseTo("entry-4");
  const other = offsetFetcher();
  const otherView = await mount(other.fetcher, { q: "y" });
  assert.deepEqual(other.pages, [1], "条件が違えば 1 ページ目から");
  await otherView.unmount();

  const disabled = offsetFetcher();
  const disabledView = await mount(disabled.fetcher, { q: "x", enabled: false });
  assert.deepEqual(disabledView.query().items, [], "enabled=false は覚えを使わない");
  await disabledView.unmount();
});

test("取得の誤りの後は覚えず、戻っても取り直す", async () => {
  linkTo("entry-5");
  const failing = offsetFetcher(1);
  const view = await mount(failing.fetcher);
  assert.ok(view.query().error);
  await view.unmount();

  await traverseTo("entry-5");
  const retry = offsetFetcher();
  const again = await mount(retry.fetcher);
  assert.deepEqual(retry.pages, [1]);
  await again.unmount();
});

test("全ページを読み終えた一覧(hasMore=false)も、戻りで覚えの全部で描き取り直さない(router の受け手が先に足されていても)", async () => {
  const { flushSync } = await import("react-dom");
  linkTo("entry-6");
  const first = offsetFetcher();
  const view = await mount(first.fetcher);
  for (let i = 0; i < 3; i += 1) await act(async () => view.query().loadMore());
  assert.equal(view.query().hasMore, false, "全ページを読み終えた");
  assert.deepEqual(view.query().items, ROWS);
  await view.unmount();

  // Next の router の受け手は ScrollRestoreRoot より先に足される(受け手の順そのものは src/lib/scrollRestore/restore.test.ts が見る)
  const back = offsetFetcher();
  const latestRef: { current: Query | null } = { current: null };
  const Probe = () => {
    latestRef.current = useInfiniteScrollQuery<string, { q: string }>({ fetcher: back.fetcher as never, limit: LIMIT, params: { q: "all" } });
    return null;
  };
  const screenRoot = createRoot(document.createElement("div"));
  const routerListener = () => flushSync(() => screenRoot.render(createElement(Probe)));
  window.addEventListener("popstate", routerListener);
  const holder = createRoot(document.createElement("div"));
  await act(async () => holder.render(createElement(ScrollRestoreRoot)));
  linkTo("entry-7");
  navigation.currentEntry.key = "entry-6";
  await act(async () => {
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  window.removeEventListener("popstate", routerListener);
  assert.deepEqual(latestRef.current!.items, ROWS, "読み込み済みの全部");
  assert.equal(latestRef.current!.hasMore, false);
  assert.deepEqual(back.pages, [], "取り直さない");
  await act(async () => screenRoot.unmount());
  await act(async () => holder.unmount());
});

test("StrictMode の二度の effect でも、覚えで描いた後に続きのページを取りに行かない(全ページを読み終えた一覧も)", async () => {
  linkTo("entry-8");
  const first = offsetFetcher();
  const view = await mount(first.fetcher);
  for (let i = 0; i < 3; i += 1) await act(async () => view.query().loadMore());
  assert.equal(view.query().hasMore, false);
  await view.unmount();

  linkTo("entry-9");
  await traverseTo("entry-8");
  const back = offsetFetcher();
  const again = await mount(back.fetcher, { strict: true });
  assert.deepEqual(again.query().items, ROWS);
  assert.deepEqual(back.pages, [], "飛ばした tick の走らせ直しで取らない");
  await act(async () => again.query().loadMore());
  assert.deepEqual(back.pages, [], "hasMore=false の続きは取らない");
  await again.unmount();

  linkTo("entry-10");
  const partial = offsetFetcher();
  const partialView = await mount(partial.fetcher);
  await partialView.unmount();
  linkTo("entry-11");
  await traverseTo("entry-10");
  const partialBack = offsetFetcher();
  const partialAgain = await mount(partialBack.fetcher, { strict: true });
  assert.deepEqual(partialBack.pages, [], "続きがある一覧も、戻った直後は取らない");
  await act(async () => partialAgain.query().loadMore());
  assert.deepEqual(partialBack.pages, [2], "続きは loadMore で覚えた位置から");
  await partialAgain.unmount();
});
