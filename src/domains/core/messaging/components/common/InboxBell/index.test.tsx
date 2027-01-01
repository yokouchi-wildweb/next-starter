// InboxBell の検査(jsdom の上で描く。props だけの部品、D226)。
// - ベルのリンクは href へ、未読 0 は数の印なし、1 はそのまま、100 以上は 99+
// - 読み上げは未読の数つき(0 は「お知らせ」)、label を渡せばそれ
// - 棚の Link は偽物(props を a に渡す)
// 実行: pnpm test src/domains/core/messaging/components/common/InboxBell/index.test.tsx
import { after, before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { pretendToBeVisual: true });
const g = globalThis as Record<string, unknown>;
g.window = dom.window;
g.document = dom.window.document;
g.HTMLElement = dom.window.HTMLElement;
g.Node = dom.window.Node;
g.MouseEvent = dom.window.MouseEvent;
g.IS_REACT_ACT_ENVIRONMENT = true;
// 棚の Link は偽物(本物の next/link は jsdom に無い self を読む)。props をそのまま a に渡す
mock.module("@/components/Navigation/Link", {
  namedExports: { Link: ({ children, ...props }: { children: unknown }) => createElement("a", props, children as never) },
});

let act: typeof import("react").act;
let createRoot: typeof import("react-dom/client").createRoot;
let mod: typeof import("./index");
before(async () => {
  ({ act } = await import("react"));
  ({ createRoot } = await import("react-dom/client"));
  mod = await import("./index");
});
after(() => dom.window.close());

const render = async (props: Parameters<typeof import("./index").InboxBell>[0]) => {
  const host = document.createElement("div");
  const root = createRoot(host);
  await act(async () => root.render(createElement(mod.InboxBell, props)));
  const link = host.querySelector("a")!;
  const badge = link.querySelector("span");
  await act(async () => root.unmount());
  return { href: link.getAttribute("href"), label: link.getAttribute("aria-label"), badge: badge?.textContent ?? null };
};

test("未読 0 は数の印なし、読み上げは「お知らせ」、行き先は href", async () => {
  assert.deepEqual(await render({ count: 0, href: "/messages" }), { href: "/messages", label: "お知らせ", badge: null });
});

test("未読 1 はそのまま、100 以上は 99+。読み上げは未読の数つき", async () => {
  assert.deepEqual(await render({ count: 1, href: "/messages" }), { href: "/messages", label: "お知らせ(未読 1 件)", badge: "1" });
  const many = await render({ count: 120, href: "/messages" });
  assert.equal(many.badge, "99+");
  assert.equal(many.label, "お知らせ(未読 120 件)");
});

test("数を読めなかった時は「-」の印と読み上げ(未読なしと見せない)", async () => {
  assert.deepEqual(await render({ count: 0, countFailed: true, href: "/messages" }), {
    href: "/messages",
    label: "お知らせ(未読の数を取得できませんでした)",
    badge: "-",
  });
});

test("label を渡せば読み上げはその文", async () => {
  assert.equal((await render({ count: 3, href: "/x", label: "通知" })).label, "通知");
});

test("inboxBellBadgeText: 0 以下は null、99 まではそのまま、超えると 99+", () => {
  assert.equal(mod.inboxBellBadgeText(0), null);
  assert.equal(mod.inboxBellBadgeText(-1), null);
  assert.equal(mod.inboxBellBadgeText(99), "99");
  assert.equal(mod.inboxBellBadgeText(100), "99+");
});
