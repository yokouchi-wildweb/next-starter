// AdminPageCenter(center の置き場所)の検査(jsdom の上で hydration から動かす)。
// - 最初の HTML は 2 か所、hydration の後は幅に合う 1 か所だけ(不一致のエラーは出ない)
// - アプリの中の移動(最初からクライアントで描く)は 1 回しか作らない / 幅が sm をまたぐと場所が移り、中身は 1 つのまま
// 実行: pnpm test src/app/admin/_layout/AdminPageCenter.render.test.tsx
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { useEffect } from "react";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { pretendToBeVisual: true });
const g = globalThis as Record<string, unknown>;
g.window = dom.window;
g.document = dom.window.document;
g.HTMLElement = dom.window.HTMLElement;
g.Node = dom.window.Node;
g.Element = dom.window.Element;
g.Event = dom.window.Event;
g.IS_REACT_ACT_ENVIRONMENT = true;

// 画面の幅(px)。jsdom に matchMedia は無いので、部品が使う 2 つの問い合わせだけを答える
let width = 375;
const listeners = new Set<() => void>();
const matches: Record<string, () => boolean> = { "(width < 40rem)": () => width < 640, "(width >= 40rem)": () => width >= 640 };
dom.window.matchMedia = ((query: string) => ({
  get matches() {
    assert.ok(matches[query], `知らない問い合わせ: ${query}`);
    return matches[query]();
  },
  addEventListener: (_: string, fn: () => void) => listeners.add(fn),
  removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
})) as unknown as typeof dom.window.matchMedia;

let act: typeof import("react").act;
let client: typeof import("react-dom/client");
let renderToString: typeof import("react-dom/server").renderToString;
let AdminPageCenter: typeof import("./AdminPageCenter").AdminPageCenter;
before(async () => {
  act = (await import("react")).act;
  client = await import("react-dom/client");
  ({ renderToString } = await import("react-dom/server"));
  ({ AdminPageCenter } = await import("./AdminPageCenter"));
});
after(() => dom.window.close());

const count = { mounted: 0, live: 0 };
beforeEach(() => {
  count.mounted = 0;
  count.live = 0;
});
const Part = () => {
  useEffect(() => {
    count.mounted += 1;
    count.live += 1;
    return () => {
      count.live -= 1;
    };
  }, []);
  return <b data-part="" />;
};
const Page = () => (
  <>
    <header>
      <AdminPageCenter place="header">
        <Part />
      </AdminPageCenter>
    </header>
    <main>
      <AdminPageCenter place="body">
        <Part />
      </AdminPageCenter>
    </main>
  </>
);
const places = (host: Element) => [...host.querySelectorAll("[data-part]")].map((el) => el.closest("header, main")!.tagName.toLowerCase());

for (const [px, place] of [[375, "main"], [639, "main"], [640, "header"], [1280, "header"]] as const) {
  test(`${px}px: 最初の HTML は 2 か所、hydration の後は ${place} の 1 つだけ。クライアントで描く時は最初から 1 つ`, () => {
    width = px;
    const host = document.createElement("div");
    host.innerHTML = renderToString(<Page />);
    assert.deepEqual(places(host), ["header", "main"]);
    const errors: unknown[] = [];
    let root!: ReturnType<typeof client.hydrateRoot>;
    act(() => {
      root = client.hydrateRoot(host, <Page />, { onRecoverableError: (error) => errors.push(error) });
    });
    assert.deepEqual(errors, []);
    assert.deepEqual(places(host), [place]);
    assert.equal(count.live, 1);
    act(() => root.unmount());

    count.mounted = 0;
    const fresh = client.createRoot(host);
    act(() => fresh.render(<Page />));
    assert.deepEqual(places(host), [place]);
    assert.deepEqual(count, { mounted: 1, live: 1 });
    act(() => fresh.unmount());
  });
}

test("幅が sm をまたぐと場所が移り、中身は 1 つのまま作り直される", () => {
  width = 430;
  const host = document.createElement("div");
  const root = client.createRoot(host);
  act(() => root.render(<Page />));
  assert.deepEqual(places(host), ["main"]);
  width = 900;
  act(() => listeners.forEach((fn) => fn()));
  assert.deepEqual(places(host), ["header"]);
  assert.deepEqual(count, { mounted: 2, live: 1 });
  act(() => root.unmount());
  assert.equal(listeners.size, 0);
});
