// InboxList と流れの hook useInboxList の検査(jsdom の上で描く。useInboxList の下の hook と toast は偽物 = 入れ物 + useInboxList を本物で通す)。
// - 行・未読の印・0 件の文言
// - 未読の行を押すと既読にして一覧の印を変え、詳細のモーダル(D120: 詳しい表示のレイアウトと欄の中身)で開く。既読の行は呼ばない
// - 詳しい表示の hook(useInboxItemDetail)は偽物(本物は SWR + axios で本当に取りに行き、node のプロセスが終わらない)
// - 「すべて既読にする」は全部既読にして未読の行の印を変え、知らせる
// - rowAction "link": 行き先のある行は既読にして棚の router で移り、詳細を開かない。行き先の無い行は詳細(router は偽物)
// 実行: pnpm test src/domains/core/messaging/components/InboxList/index.test.tsx
// (package.json に type: module が無いので tsx は CJS として読む = top-level await 不可 → before() で import)
import { after, before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { JSDOM } from "jsdom";

import { fieldsForChannel, type MessageLayout } from "@/lib/messaging";

import { layout as noticeLayout } from "@/domains/core/messaging/plugs/messagingLayouts/notice/layout";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { pretendToBeVisual: true });
const g = globalThis as Record<string, unknown>;
g.window = dom.window;
g.document = dom.window.document;
g.HTMLElement = dom.window.HTMLElement;
g.Node = dom.window.Node;
g.MouseEvent = dom.window.MouseEvent;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.IntersectionObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

type Item = { id: string; title: string | null; body: string; link: string | null; image: null; metadata: null; publishedAt: string; read: boolean };
const item = (id: string, read: boolean, link: string | null = null): Item => ({ id, title: `題 ${id}`, body: `本文 ${id}`, link, image: null, metadata: null, publishedAt: "2026-11-01T00:00:00.000Z", read });

/** 詳しい表示(GET /api/me/messaging/inbox/[id] と同じ形: 行 + レイアウト notice の鍵・版・欄の中身・お知らせの送信チャンネルの欄の宣言、D120) */
const detailOf = <T extends { id: string; title: string | null; body: string }>(row: T) => ({
  ...row,
  layout: "notice",
  layoutVersion: 1,
  values: { subject: row.title ?? "", blocks: [{ type: "paragraph", text: row.body }] },
  fields: fieldsForChannel(noticeLayout as MessageLayout, "inApp"),
});

let items: Item[] = [];
const detailRequests: (string | null)[] = [];
const updates: { matched: string[] }[] = [];
const reads: string[] = [];
let readAlls = 0;
/** 未読の数を読めない(一覧は読めている) */
let unreadFails = false;

mock.module("@/domains/core/messaging/hooks/useInboxItems", {
  namedExports: {
    useInboxItems: () => ({
      items,
      isInitialLoading: false,
      isFetchingMore: false,
      hasMore: false,
      error: null,
      sentinelRef: () => {},
      retry: () => {},
      updateItems: (predicate: (row: Item) => boolean) => {
        updates.push({ matched: items.filter(predicate).map((row) => row.id) });
      },
    }),
  },
});
mock.module("@/domains/core/messaging/hooks/useInboxItemDetail", {
  namedExports: {
    useInboxItemDetail: (id: string | null) => {
      detailRequests.push(id);
      const row = id ? items.find((entry) => entry.id === id) : undefined;
      return { detail: row ? detailOf(row) : null, error: null, isLoading: false };
    },
    inboxItemDetailKey: (id: string) => `messaging/inbox/item/${id}`,
  },
});
mock.module("@/domains/core/messaging/hooks/useInboxUnreadCount", {
  namedExports: { useInboxUnreadCount: () => (unreadFails ? { count: 0, isLoaded: false, error: new Error("x") } : { count: items.filter((row) => !row.read).length, isLoaded: true }) },
});
mock.module("@/domains/core/messaging/hooks/useMarkInboxItemRead", {
  namedExports: {
    useMarkInboxItemRead: () => ({
      markRead: async (id: string) => {
        reads.push(id);
      },
    }),
  },
});
mock.module("@/domains/core/messaging/hooks/useMarkAllInboxRead", {
  namedExports: {
    useMarkAllInboxRead: () => ({
      markAllRead: async () => {
        readAlls += 1;
      },
    }),
  },
});
// Modal は Radix(portal・focus)を jsdom で動かさない偽物: 開いている間だけ題と中身を描く
mock.module("@/components/Overlays/Modal", {
  defaultExport: ({ open, title, children }: { open: boolean; title?: unknown; children?: unknown }) =>
    open ? createElement("section", { "data-testid": "modal" }, title as never, children as never) : null,
});
const pushes: string[] = [];
mock.module("@/components/Navigation/NavigationPort", {
  namedExports: { useShelfRouter: () => ({ push: (href: string) => void pushes.push(href) }) },
});
const toasts: string[] = [];
mock.module("@/lib/toast", { namedExports: { useToast: () => ({ showToast: (message: string, kind: string) => void toasts.push(`${kind}:${message}`) }) } });

let act: typeof import("react").act;
let createRoot: typeof import("react-dom/client").createRoot;
let InboxList: typeof import("./index").InboxList;
before(async () => {
  ({ act } = await import("react"));
  ({ createRoot } = await import("react-dom/client"));
  ({ InboxList } = await import("./index"));
});
after(() => dom.window.close());
beforeEach(() => {
  updates.length = 0;
  reads.length = 0;
  detailRequests.length = 0;
  readAlls = 0;
  pushes.length = 0;
});

const mount = async (props: Parameters<typeof InboxList>[0] = {}) => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(createElement(InboxList, props)));
  return { container, unmount: () => act(async () => root.unmount()) };
};
const button = (container: HTMLElement, text: string) =>
  [...container.querySelectorAll("button")].find((b) => (b.textContent ?? "").includes(text));

test("行と未読の印を描き、0 件は文言を出す", async () => {
  items = [item("a", false), item("b", true)];
  const view = await mount();
  const text = view.container.textContent ?? "";
  assert.match(text, /題 a/);
  assert.match(text, /題 b/);
  assert.equal(text.match(/未読/g)?.length, 1, "未読の印は未読の行だけ");
  await view.unmount();

  items = [];
  const empty = await mount();
  assert.match(empty.container.textContent ?? "", /お知らせはありません/);
  assert.ok((button(empty.container, "すべて既読にする") as HTMLButtonElement).disabled, "未読 0 は押せない");
  await empty.unmount();
});

test("未読の行を押すと既読にして印を変える。既読の行は API を呼ばない", async () => {
  items = [item("a", false), item("b", true)];
  const view = await mount();
  await act(async () => button(view.container, "題 a")!.click());
  assert.deepEqual(reads, ["a"]);
  assert.deepEqual(updates, [{ matched: ["a"] }]);
  assert.match(view.container.querySelector("[data-testid=modal]")?.textContent ?? "", /本文 a/, "詳細を開く(レイアウトの欄の中身で描く)");
  assert.ok(detailRequests.includes("a"), "開いた行の詳しい表示を取る");

  await act(async () => button(view.container, "題 b")!.click());
  assert.deepEqual(reads, ["a"], "既読の行は呼ばない");
  await view.unmount();
});

test("すべて既読にする → API を呼び、未読の行の印を変える", async () => {
  items = [item("a", false), item("b", true), item("c", false)];
  const view = await mount();
  await act(async () => button(view.container, "すべて既読にする")!.click());
  assert.equal(readAlls, 1);
  assert.deepEqual(updates, [{ matched: ["a", "c"] }]);
  assert.deepEqual(toasts.at(-1), "success:すべて既読にしました");
  await view.unmount();
});

test("既定(modal)は行き先のある行も詳細を開き、移らない", async () => {
  items = [item("a", false, "/items/1")];
  const view = await mount();
  await act(async () => button(view.container, "題 a")!.click());
  assert.deepEqual(pushes, []);
  assert.ok(view.container.querySelector("[data-testid=modal]"), "詳細を開く");
  await view.unmount();
});

test("rowAction link: 行き先のある未読の行は既読にして移り、詳細を開かない。既読の行は移るだけ、行き先の無い行は詳細", async () => {
  items = [item("a", false, "/items/1"), item("b", true, "https://example.com/x"), item("c", false)];
  const view = await mount({ rowAction: "link" });
  await act(async () => button(view.container, "題 a")!.click());
  assert.deepEqual(reads, ["a"]);
  assert.deepEqual(updates, [{ matched: ["a"] }]);
  assert.deepEqual(pushes, ["/items/1"]);
  assert.equal(view.container.querySelector("[data-testid=modal]"), null, "詳細は開かない");

  await act(async () => button(view.container, "題 b")!.click());
  assert.deepEqual(reads, ["a"], "既読の行は呼ばない");
  assert.deepEqual(pushes, ["/items/1", "https://example.com/x"], "外の URL も棚の router へ");

  await act(async () => button(view.container, "題 c")!.click());
  assert.deepEqual(pushes, ["/items/1", "https://example.com/x"], "行き先の無い行は移らない");
  assert.match(view.container.querySelector("[data-testid=modal]")?.textContent ?? "", /本文 c/, "詳細を開く");
  await view.unmount();
});

test("未読の数を読めなかった時も「すべて既読にする」は押せる(0 と見て止めない)", async () => {
  items = [item("a", false)];
  unreadFails = true;
  const view = await mount();
  assert.equal((button(view.container, "すべて既読にする") as HTMLButtonElement).disabled, false);
  await view.unmount();
  unreadFails = false;
});
