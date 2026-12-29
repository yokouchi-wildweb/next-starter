// MessagePreferenceChannels(通知設定の 1 段目)の検査(jsdom の上で描く。hook と toast と棚の Link は偽物)。
// - 並び: 上に『すべての連絡を止める』、その下に中身のある送信チャンネルの行(題・今の状態の 1 行・2 段目への住所)。カテゴリーのスイッチは無い
// - 状態の 1 行: 受け取る / 受け取らない / すべて止めている / 連携が必要 / 届かない
// - 全部: setAll / 送信チャンネルが無ければ文言 / 送信チャンネルが 1 つでもこの段を出す
// 実行: pnpm test src/domains/core/messaging/components/MessagePreferenceChannels/index.test.tsx
// (package.json に type: module が無いので tsx は CJS として読む = top-level await 不可 → before() で import)
import { after, before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><body></body></html>");
const g = globalThis as Record<string, unknown>;
g.window = dom.window;
g.document = dom.window.document;
g.HTMLElement = dom.window.HTMLElement;
g.HTMLInputElement = dom.window.HTMLInputElement;
g.Node = dom.window.Node;
g.MouseEvent = dom.window.MouseEvent;
g.IS_REACT_ACT_ENVIRONMENT = true;

const calls: unknown[][] = [];
let preferences: unknown = null;
mock.module("@/domains/core/messaging/hooks/useMessagePreferences", {
  namedExports: {
    useMessagePreferences: () => ({
      preferences,
      isLoading: false,
      error: null,
      retry: () => {},
      pendingKey: null,
      setCell: async (...args: unknown[]) => void calls.push(["cell", ...args]),
      setCategoryWide: async (...args: unknown[]) => void calls.push(["category", ...args]),
      setChannelWide: async (...args: unknown[]) => void calls.push(["channel", ...args]),
      setAll: async (...args: unknown[]) => void calls.push(["all", ...args]),
      setKind: async () => {},
    }),
  },
});
mock.module("@/lib/toast", { namedExports: { useToast: () => ({ showToast: () => {} }) } });
mock.module("@/components/Navigation/Link", {
  namedExports: {
    Link: ({ href, children, className, target, rel }: { href: string; children: unknown; className?: string; target?: string; rel?: string }) =>
      createElement("a", { href, className, target, rel }, children as never),
  },
});

let act: typeof import("react").act;
let createRoot: typeof import("react-dom/client").createRoot;
let MessagePreferenceChannels: typeof import("./index").MessagePreferenceChannels;
before(async () => {
  ({ act } = await import("react"));
  ({ createRoot } = await import("react-dom/client"));
  ({ MessagePreferenceChannels } = await import("./index"));
});
after(() => dom.window.close());

const LINE_START = "/api/auth/connections/line/start?redirect_after=%2Fmypage%2Faccount%2Fnotifications";
const lineChannel = () => (preferences as { channels: Record<string, unknown>[] }).channels[1];
const cat = (key: string, label: string, optedOut = false, via: string | null = null) => ({ key, label, description: null, optedOut, via });
beforeEach(() => {
  calls.length = 0;
  preferences = {
    allOptedOut: false,
    categories: [
      { key: "campaign", optedOut: false },
      { key: "likes", optedOut: false },
    ],
    kinds: [{ kind: "promotion", optedOut: true }],
    channels: [
      {
        key: "email", label: "メール", address: "ready", connectHref: null, reachHref: null, optedOut: false,
        kinds: [
          { kind: "activity", groups: [
            { key: null, label: null, categories: [cat("likes", "いいね")] },
            { key: "social", label: "つながり", categories: [cat("follows", "フォロー")] },
          ] },
          { kind: "promotion", groups: [{ key: null, label: null, categories: [cat("campaign", "キャンペーン", true, "kind")] }] },
        ],
      },
      {
        key: "line", label: "LINE", address: "missing", connectHref: LINE_START, reachHref: null, optedOut: false,
        kinds: [{ kind: "promotion", groups: [{ key: null, label: null, categories: [cat("campaign", "キャンペーン")] }] }],
      },
    ],
  };
});

const mount = async () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(createElement(MessagePreferenceChannels)));
  return { container, unmount: () => act(async () => root.unmount()) };
};
const byLabel = (c: HTMLElement, label: string) => c.querySelector(`[aria-label="${label}"]`) as HTMLInputElement | null;
const text = (c: HTMLElement) => c.textContent ?? "";
const order = (c: HTMLElement, parts: string[]) => {
  const t = text(c);
  const at = parts.map((p) => t.indexOf(p));
  assert.ok(at.every((i) => i >= 0), `見つからない: ${parts.filter((_, i) => at[i] < 0).join(", ")}`);
  assert.deepEqual([...at].sort((a, b) => a - b), at, `並びが違う: ${parts.join(" > ")}`);
};

const rowOf = (c: HTMLElement, href: string) => c.querySelector(`a[href="${href}"]`);

test("並び: 全部の切り替え > 送信チャンネルの行(2 段目への住所)。カテゴリーのスイッチは無い", async () => {
  const view = await mount();
  order(view.container, ["すべての通知を受け取らない", "メール", "LINE"]);
  assert.match(rowOf(view.container, "/mypage/account/notifications/email")?.textContent ?? "", /メール受け取る/);
  assert.match(rowOf(view.container, "/mypage/account/notifications/line")?.textContent ?? "", /LINE連携が必要です/);
  assert.equal(byLabel(view.container, "いいねをメールで受け取る"), null, "カテゴリーの行は 2 段目");
  assert.equal(byLabel(view.container, "メールで受け取る"), null, "送信チャンネルまるごとも 2 段目");
  await view.unmount();
});

test("状態の 1 行: 受け取らない・届かない・すべて止めている(連携が必要・届かないは全部の停止より先)", async () => {
  const p = preferences as { allOptedOut: boolean; channels: Record<string, unknown>[] };
  Object.assign(p.channels[0], { optedOut: true });
  Object.assign(lineChannel(), { address: "unreachable" });
  const view = await mount();
  assert.match(rowOf(view.container, "/mypage/account/notifications/email")?.textContent ?? "", /受け取らない/);
  assert.match(rowOf(view.container, "/mypage/account/notifications/line")?.textContent ?? "", /届かない状態です/);
  await view.unmount();

  p.allOptedOut = true;
  Object.assign(p.channels[0], { optedOut: false });
  const all = await mount();
  assert.match(rowOf(all.container, "/mypage/account/notifications/email")?.textContent ?? "", /すべての通知を受け取らない設定になっています/);
  assert.match(rowOf(all.container, "/mypage/account/notifications/line")?.textContent ?? "", /届かない状態です/);
  await all.unmount();
});

test("全部: 押すと setAll", async () => {
  const view = await mount();
  await act(async () => byLabel(view.container, "すべての通知を受け取らない")!.click());
  assert.deepEqual(calls, [["all", true]]);
  await view.unmount();
});

test("送信チャンネルが 1 つでもこの段を出し、中身の無い送信チャンネルは行にしない", async () => {
  const p = preferences as { channels: Record<string, unknown>[] };
  Object.assign(lineChannel(), { kinds: [] });
  const view = await mount();
  assert.ok(byLabel(view.container, "すべての通知を受け取らない"));
  assert.ok(rowOf(view.container, "/mypage/account/notifications/email"));
  assert.equal(rowOf(view.container, "/mypage/account/notifications/line"), null);
  assert.equal(p.channels.length, 2);
  await view.unmount();
});

test("送信チャンネルが無ければ文言", async () => {
  preferences = { allOptedOut: false, categories: [], kinds: [], channels: [] };
  const view = await mount();
  assert.match(text(view.container), /設定できる通知はありません/);
  await view.unmount();
});
