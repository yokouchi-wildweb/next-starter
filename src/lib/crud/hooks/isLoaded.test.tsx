// 一覧・件数のフックの isLoaded の検査(jsdom の上で SWR を本物のまま動かす。取る関数は偽物)。
// - 最初の取得の途中・失敗・取らない時(enabled: false / key null)は false、結果を受け取ったら 0 件でも true
// - 受け取った後の再検証が失敗しても true のまま(前の data も残る)、条件が変われば取れるまで false
// - useDomainList の suspense: フックが入れる仮の [] は数えない / 呼び手の fallbackData は初めから true
// 実行: pnpm test src/lib/crud/hooks/isLoaded.test.tsx
import { after, before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createElement, Suspense, type ReactNode } from "react";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><body></body></html>");
const g = globalThis as Record<string, unknown>;
g.window = dom.window;
g.document = dom.window.document;
g.HTMLElement = dom.window.HTMLElement;
g.Node = dom.window.Node;
g.IS_REACT_ACT_ENVIRONMENT = true;

/** useFetchDomains が呼ぶ口の応答(テストごとに差し替える) */
let domainsReply: () => Promise<unknown[]> = async () => [];
mock.module("../client/domainClient", { namedExports: { domainClient: { fetchDomains: () => domainsReply() } } });

let act: typeof import("react").act;
let createRoot: typeof import("react-dom/client").createRoot;
let SWRConfig: typeof import("swr").SWRConfig;
let useSearchDomain: typeof import("./useSearchDomain").useSearchDomain;
let useDomainList: typeof import("./useDomainList").useDomainList;
let useSearchForSortingDomain: typeof import("./useSearchForSortingDomain").useSearchForSortingDomain;
let useCountDomain: typeof import("./useCountDomain").useCountDomain;
let useFetchDomains: typeof import("./useFetchDomains").useFetchDomains;
before(async () => {
  ({ act } = await import("react"));
  ({ createRoot } = await import("react-dom/client"));
  // hook と同じ swr の写し(tsx では hook が require で読む)。await import("swr") は別の写しで、provider が hook に効かない
  ({ SWRConfig } = (await import("node:module")).createRequire(import.meta.url)("swr") as typeof import("swr"));
  ({ useSearchDomain } = await import("./useSearchDomain"));
  ({ useDomainList } = await import("./useDomainList"));
  ({ useSearchForSortingDomain } = await import("./useSearchForSortingDomain"));
  ({ useCountDomain } = await import("./useCountDomain"));
  ({ useFetchDomains } = await import("./useFetchDomains"));
});
after(() => dom.window.close());

/** 外から結果を決める 1 回分の取得 */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((ok, ng) => {
    resolve = ok;
    reject = ng;
  });
  return { promise, resolve, reject };
}

/** フックを描き、描画ごとの戻り値を全部残す。キャッシュはテストごとに空から */
async function mount<R, P>(useHook: (props: P) => R, initial: P) {
  const seen: R[] = [];
  const report = (value: R) => {
    seen.push(value);
  };
  const Probe = ({ props, report }: { props: P; report: (value: R) => void }): ReactNode => {
    report(useHook(props));
    return null;
  };
  const cache = new Map();
  const config = { provider: () => cache, dedupingInterval: 0, shouldRetryOnError: false };
  const root = createRoot(document.createElement("div"));
  const render = (props: P) =>
    act(async () => {
      root.render(createElement(SWRConfig, { value: config }, createElement(Suspense, { fallback: null }, createElement(Probe, { props, report }))));
    });
  await render(initial);
  return { seen, now: () => seen.at(-1)!, render, unmount: () => act(async () => root.unmount()) };
}

type Loadable = { isLoaded: boolean; isLoading: boolean; error: unknown; reload: () => Promise<unknown> };

/** どのフックも同じ意味か: 途中 → 最初の失敗 → 0 件の成功 → 再検証の失敗 */
async function checkLifecycle(makeHook: (fetcher: () => Promise<never>) => () => Loadable, emptyReply: unknown) {
  const replies = [deferred<unknown>(), deferred<unknown>(), deferred<unknown>()];
  let call = 0;
  const view = await mount(makeHook(() => replies[call++]!.promise as Promise<never>), undefined);
  assert.equal(view.now().isLoaded, false, "途中");
  assert.equal(view.now().isLoading, true);

  await act(async () => replies[0]!.reject(new Error("first")));
  assert.equal(view.now().isLoaded, false, "最初の失敗");
  assert.equal(view.now().isLoading, false);
  assert.ok(view.now().error);

  await act(async () => {
    const done = view.now().reload();
    replies[1]!.resolve(emptyReply);
    await done;
  });
  assert.equal(view.now().isLoaded, true, "0 件の成功");

  await act(async () => {
    const done = view.now().reload().catch(() => undefined);
    replies[2]!.reject(new Error("later"));
    await done;
  });
  assert.equal(view.now().isLoaded, true, "後の再検証の失敗");
  assert.ok(view.now().error);
  await view.unmount();
}

const EMPTY_PAGE = { results: [], total: 0 };

test("5 つのフックとも: 途中と最初の失敗は false、0 件の成功で true、後の失敗でも true のまま", async () => {
  await checkLifecycle((fetcher) => () => {
    const result = useSearchDomain("x/search", fetcher, {});
    return { ...result, reload: () => result.mutate() };
  }, EMPTY_PAGE);
  await checkLifecycle((fetcher) => () => {
    const result = useDomainList("x", fetcher);
    return { ...result, reload: () => result.mutate() };
  }, []);
  await checkLifecycle((fetcher) => () => {
    const result = useSearchForSortingDomain("x/sort", fetcher, {});
    return { ...result, reload: () => result.mutate() };
  }, EMPTY_PAGE);
  await checkLifecycle((fetcher) => () => {
    const result = useCountDomain("x/count", fetcher, {});
    return { ...result, reload: () => result.mutate() };
  }, { total: 0 });
  await checkLifecycle((fetcher) => {
    domainsReply = fetcher;
    return () => {
      const result = useFetchDomains();
      return { ...result, reload: () => result.refetch() };
    };
  }, []);
});

test("取らない時(enabled: false / key null)は false、条件が変わると取れるまで false", async () => {
  const replies: Record<string, ReturnType<typeof deferred<{ results: string[]; total: number }>>> = { a: deferred(), b: deferred() };
  const view = await mount(
    (props: { q: string; enabled: boolean }) => useSearchDomain<string, { q: string }>("x/search", ({ q }) => replies[q]!.promise, props),
    { q: "a", enabled: false },
  );
  assert.equal(view.now().isLoaded, false);
  assert.equal(view.now().isLoading, false);

  await view.render({ q: "a", enabled: true });
  await act(async () => replies.a!.resolve({ results: ["1"], total: 1 }));
  assert.deepEqual([view.now().isLoaded, view.now().total], [true, 1]);

  await view.render({ q: "b", enabled: true });
  assert.deepEqual([view.now().isLoaded, view.now().total], [false, 0]);
  await act(async () => replies.b!.resolve({ results: [], total: 0 }));
  assert.deepEqual([view.now().isLoaded, view.now().total], [true, 0]);

  await view.render({ q: "a", enabled: false });
  assert.equal(view.now().isLoaded, false);
  await view.unmount();

  const sorting = await mount(() => useSearchForSortingDomain<string>(null, async () => EMPTY_PAGE, {}), undefined);
  assert.equal(sorting.now().isLoaded, false);
  await sorting.unmount();
});

test("useDomainList の suspense: 仮の [] は数えず、本物の結果(0 件でも)で true になる", async () => {
  const reply = deferred<string[]>();
  // 仮の値がある時、SWR は取得を描画の後のタイマーで始める。始まる前に結果を渡すと act がそれを待たない
  const started = deferred<void>();
  const fetcher = () => {
    started.resolve();
    return reply.promise;
  };
  const view = await mount(() => useDomainList<string>("x", fetcher, { suspense: true }), undefined);
  assert.deepEqual([view.now().isLoaded, view.now().data], [false, []]);
  // 仮の配列は外へ出ない(呼び手が書き換えても次の画面に残らない)
  view.now().data.push("dirty");
  await act(async () => started.promise);
  await act(async () => reply.resolve([]));
  assert.deepEqual([view.now().isLoaded, view.now().data], [true, []]);
  await view.unmount();

  const next = await mount(() => useDomainList<string>("y", () => new Promise<string[]>(() => {}), { suspense: true }), undefined);
  assert.deepEqual([next.now().isLoaded, next.now().data], [false, []]);
  await next.unmount();
});

test("useDomainList: 呼び手の fallbackData は空でも初めから true(suspense の有無に依らない)", async () => {
  for (const suspense of [true, false]) {
    const initial: string[] = [];
    const view = await mount(() => useDomainList<string>("x", () => new Promise<string[]>(() => {}), { suspense, fallbackData: initial }), undefined);
    assert.equal(view.seen[0]!.isLoaded, true);
    assert.equal(view.now().data, initial);
    await view.unmount();
  }
});
