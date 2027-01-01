// useInboxBell の検査(jsdom の上で描く。門・ログイン・未読の数の hook は偽物)。
// - 門 messagingInbox 閉(enabled を渡しても)/ 未ログイン / showBell 切は visible false、未読の数を取らない(enabled: false)、count 0
// - 開・ログイン中・既定(config の showBell 入)は visible、数を取って返す。行き先は /messages
// 実行: pnpm test src/domains/core/messaging/hooks/useInboxBell.test.tsx
// (package.json に type: module が無いので tsx は CJS として読む = top-level await 不可 → before() で import)
import { after, before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
const g = globalThis as Record<string, unknown>;
g.window = dom.window;
g.document = dom.window.document;
g.HTMLElement = dom.window.HTMLElement;
g.Node = dom.window.Node;
g.IS_REACT_ACT_ENVIRONMENT = true;

let user: unknown = { userId: "u1" };
let inboxOpen = true;
let unreadFails = false;
const gateReads: string[] = [];
const fetchEnabled: boolean[] = [];
mock.module("@/featureGate/client", {
  namedExports: { useGate: () => ({ enabled: (name: string) => (gateReads.push(name), inboxOpen) }) },
});
mock.module("@/domains/core/auth/hooks/useAuthSession", { namedExports: { useAuthSession: () => ({ user }) } });
mock.module("@/domains/core/messaging/hooks/useInboxUnreadCount", {
  namedExports: {
    useInboxUnreadCount: (options: { enabled?: boolean }) => {
      fetchEnabled.push(Boolean(options.enabled));
      if (options.enabled && unreadFails) return { count: 0, isLoaded: false, error: new Error("x"), isLoading: false, revalidate: () => {} };
      return { count: options.enabled ? 7 : 0, isLoaded: Boolean(options.enabled), error: null, isLoading: false, revalidate: () => {} };
    },
  },
});

let act: typeof import("react").act;
let createRoot: typeof import("react-dom/client").createRoot;
let mod: typeof import("./useInboxBell");
before(async () => {
  ({ act } = await import("react"));
  ({ createRoot } = await import("react-dom/client"));
  mod = await import("./useInboxBell");
});
after(() => dom.window.close());
beforeEach(() => {
  user = { userId: "u1" };
  inboxOpen = true;
  gateReads.length = 0;
  fetchEnabled.length = 0;
});

type Hook = ReturnType<typeof import("./useInboxBell").useInboxBell>;
const read = async (options?: Parameters<typeof import("./useInboxBell").useInboxBell>[0]) => {
  const latest: { current: Hook | null } = { current: null };
  const root = createRoot(document.createElement("div"));
  const Probe = () => {
    latest.current = mod.useInboxBell(options);
    return null;
  };
  await act(async () => root.render(createElement(Probe)));
  await act(async () => root.unmount());
  return latest.current!;
};

test("既定(showBell 入)・門 開・ログイン中は見え、未読の数を取って返す。行き先は /messages", async () => {
  assert.deepEqual(await read(), { visible: true, count: 7, countFailed: false, href: "/messages" });
  assert.ok(gateReads.includes("messagingInbox"));
  assert.ok(fetchEnabled.length > 0 && fetchEnabled.every((e) => e));
});

test("門 messagingInbox 閉・未ログイン・showBell 切は見えず、取りに行かない", async () => {
  for (const setup of [() => void (inboxOpen = false), () => void (user = null)]) {
    setup();
    fetchEnabled.length = 0;
    assert.deepEqual(await read({ enabled: true }), { visible: false, count: 0, countFailed: false, href: "/messages" });
    assert.ok(fetchEnabled.length > 0 && fetchEnabled.every((e) => !e), "取らない");
    inboxOpen = true;
    user = { userId: "u1" };
  }
  fetchEnabled.length = 0;
  assert.equal((await read({ enabled: false })).visible, false);
  assert.ok(fetchEnabled.every((e) => !e), "取らない");
});

test("未読の数を読めなかった時は countFailed(見えない時は false)", async () => {
  unreadFails = true;
  assert.deepEqual(await read(), { visible: true, count: 0, countFailed: true, href: "/messages" });
  assert.equal((await read({ enabled: false })).countFailed, false);
  unreadFails = false;
});
