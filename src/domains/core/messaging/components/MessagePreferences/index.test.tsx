// MessagePreferences の検査(jsdom の上で描く。hook と toast と棚の Link は偽物)。
// - 並び: 送信チャンネル > 種別の枠(見出しだけ、スイッチなし)> グループ(グループの無いカテゴリーが先・見出しなし)> カテゴリーの行
// - 止め方 4 つ: 1 マス(setCell)・カテゴリーまるごと(最初の送信チャンネルの行に 1 回だけ、setCategoryWide)・送信チャンネルまるごと(setChannelWide)・全部(setAll)
// - 種別まるごとに止められたカテゴリーは切で、押すと setCell(サーバーが書き分ける)。全部の停止の下は押せない
// - 全部の停止の間は送信チャンネルまるごと(切)・カテゴリーまるごと(入)も全部に従って見せる。全部を戻すと各行の値に戻る(C17)
// - 宛先の無い送信チャンネルは連携の案内
// 実行: pnpm test src/domains/core/messaging/components/MessagePreferences/index.test.tsx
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
let MessagePreferences: typeof import("./index").MessagePreferences;
before(async () => {
  ({ act } = await import("react"));
  ({ createRoot } = await import("react-dom/client"));
  ({ MessagePreferences } = await import("./index"));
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
  await act(async () => root.render(createElement(MessagePreferences)));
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

test("並び: 送信チャンネル > 種別の枠 > グループ(無い方が先)> カテゴリー。種別の枠にスイッチは無い", async () => {
  const view = await mount();
  order(view.container, ["すべての通知を受け取らない", "メール", "アクティビティ", "いいね", "つながり", "フォロー", "プロモーション", "キャンペーン", "LINE"]);
  assert.equal(byLabel(view.container, "プロモーション"), null, "種別のスイッチは無い");
  await view.unmount();
});

test("1 マス: 押すと setCell。種別まるごとで止まったカテゴリーは切で理由が出て、押すと setCell(再開)", async () => {
  const view = await mount();
  await act(async () => byLabel(view.container, "いいねをメールで受け取る")!.click());
  const campaign = byLabel(view.container, "キャンペーンをメールで受け取る")!;
  assert.equal(campaign.disabled, false);
  assert.match(text(view.container), /まとめて受け取らない設定になっています/);
  await act(async () => campaign.click());
  assert.deepEqual(calls, [
    ["cell", "likes", "email", false],
    ["cell", "campaign", "email", true],
  ]);
  await view.unmount();
});

test("カテゴリーまるごとはカテゴリーが最初に出る送信チャンネルの行に 1 回だけ。押すと setCategoryWide", async () => {
  const view = await mount();
  const toggles = view.container.querySelectorAll('[aria-label$="をすべての通知方法で受け取らない"]');
  assert.equal(toggles.length, 2, "campaign と likes に 1 つずつ(LINE の campaign・categories に無い follows には出ない)");
  assert.match(text(view.container), /このカテゴリーをすべての通知方法で受け取らない/);
  await act(async () => byLabel(view.container, "いいねをすべての通知方法で受け取らない")!.click());
  assert.deepEqual(calls[0], ["category", "likes", true]);
  await view.unmount();
});

test("送信チャンネルまるごと: 送信チャンネルの枠の切り替え → setChannelWide", async () => {
  const view = await mount();
  await act(async () => byLabel(view.container, "メールで受け取る")!.click());
  assert.deepEqual(calls, [["channel", "email", true]]);
  await view.unmount();
});

test("未連携(宛先が無く連携の入口がある): スイッチと中身を出さず、連携が必要の文 +［LINEと連携する］", async () => {
  const view = await mount();
  assert.match(text(view.container), /LINEで受け取るには連携が必要です/);
  assert.equal(view.container.querySelector(`a[href="${LINE_START}"]`)?.textContent, "LINEと連携する");
  assert.equal(byLabel(view.container, "LINEで受け取る"), null, "送信チャンネルのスイッチは無い");
  assert.equal(byLabel(view.container, "キャンペーンをLINEで受け取る"), null, "カテゴリーのスイッチも無い");
  assert.doesNotMatch(text(view.container), /宛先が登録されていません/);
  await view.unmount();
});

test("届かない(友だちでない・ブロック): スイッチを出さず案内の文 +［友だち追加・ブロック解除］(案内先が無ければ文だけ)", async () => {
  Object.assign(lineChannel(), { address: "unreachable", reachHref: "https://line.me/R/ti/p/@x" });
  const view = await mount();
  assert.match(text(view.container), /公式アカウントの友だち追加またはブロック解除をすると届きます/);
  const link = view.container.querySelector('a[href="https://line.me/R/ti/p/@x"]');
  assert.equal(link?.textContent, "友だち追加・ブロック解除");
  assert.equal(link?.getAttribute("target"), "_blank");
  assert.equal(byLabel(view.container, "LINEで受け取る"), null);
  await view.unmount();

  Object.assign(lineChannel(), { reachHref: null });
  const bare = await mount();
  assert.match(text(bare.container), /公式アカウントの友だち追加またはブロック解除をすると届きます/);
  assert.equal(bare.container.querySelector('a[href^="https://line.me"]'), null);
  await bare.unmount();
});

test("連携中で届く(友だち・分からない): 今のスイッチ。宛先が無く入口も無い送信チャンネルは注記 + スイッチ", async () => {
  Object.assign(lineChannel(), { address: "ready" });
  const view = await mount();
  assert.ok(byLabel(view.container, "LINEで受け取る"));
  assert.ok(byLabel(view.container, "キャンペーンをLINEで受け取る"));
  await view.unmount();

  Object.assign(lineChannel(), { address: "missing", connectHref: null });
  const noEntry = await mount();
  assert.match(text(noEntry.container), /宛先が登録されていません/);
  assert.ok(byLabel(noEntry.container, "LINEで受け取る"));
  await noEntry.unmount();
});

test("全部: setAll。全部の停止の間は送信チャンネル・カテゴリーまるごと・全部の下のマスは押せない", async () => {
  const view = await mount();
  await act(async () => byLabel(view.container, "すべての通知を受け取らない")!.click());
  assert.deepEqual(calls, [["all", true]]);
  await view.unmount();

  const p = preferences as { allOptedOut: boolean; channels: { kinds: { groups: { categories: { optedOut: boolean; via: string | null }[] }[] }[] }[] };
  p.allOptedOut = true;
  for (const ch of p.channels) for (const f of ch.kinds) for (const gr of f.groups) for (const c of gr.categories) Object.assign(c, { optedOut: true, via: "all" });
  const locked = await mount();
  assert.ok(byLabel(locked.container, "メールで受け取る")!.disabled);
  assert.ok(byLabel(locked.container, "いいねをメールで受け取る")!.disabled);
  assert.match(text(locked.container), /すべての通知を受け取らない設定になっています/);
  // C17: 送信チャンネルの行は止めていないが、全部に従って切で見せる。カテゴリーまるごとは入(止まっている)
  assert.equal(byLabel(locked.container, "メールで受け取る")!.checked, false);
  assert.equal(byLabel(locked.container, "LINEで受け取る"), null, "未連携の LINE はスイッチを出さない");
  assert.equal(byLabel(locked.container, "いいねをすべての通知方法で受け取らない")!.checked, true);
  assert.ok(byLabel(locked.container, "いいねをすべての通知方法で受け取らない")!.disabled);
  await locked.unmount();

  // 全部を戻すと送信チャンネルの行の値に戻る
  p.allOptedOut = false;
  for (const ch of p.channels) for (const f of ch.kinds) for (const gr of f.groups) for (const c of gr.categories) Object.assign(c, { optedOut: false, via: null });
  const back = await mount();
  assert.equal(byLabel(back.container, "メールで受け取る")!.checked, true);
  assert.equal(byLabel(back.container, "メールで受け取る")!.disabled, false);
  assert.equal(byLabel(back.container, "いいねをすべての通知方法で受け取らない")!.checked, false);
  await back.unmount();
});

test("送信チャンネルが無ければ文言", async () => {
  preferences = { allOptedOut: false, categories: [], kinds: [], channels: [] };
  const view = await mount();
  assert.match(text(view.container), /設定できる通知はありません/);
  await view.unmount();
});
