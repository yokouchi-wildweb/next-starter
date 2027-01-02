// MessagePreferenceChannel(通知設定の 2 段目 = 1 つの送信チャンネル)の検査(jsdom の上で描く。hook と toast と棚の Link は偽物)。
// - 並び: その送信チャンネルだけ > 種別の枠(見出しだけ、スイッチなし)> グループ(グループの無いカテゴリーが先・見出しなし)> カテゴリーの行。全部の切り替えは無い(1 段目)
// - 止め方: 1 マス(setCell)・送信チャンネルまるごと(setChannelWide)・カテゴリーまるごと(showCategoryWide の時だけ各行に、setCategoryWide。既定は出さない)
// - 広い停止(lockedBy: 種別・全部など)の下のカテゴリーは本人の状態(ownOptedOut)のまま押せず、理由が出る(D254)
// - 全部の停止の間は送信チャンネルまるごと・カテゴリーまるごとも本人の状態のまま押せない。種別まるごとの下のカテゴリーまるごとも押せない。全部を戻すとそのまま押せる
// - 宛先の無い送信チャンネルは連携の案内、届かない送信チャンネルは友だち追加の案内 / 応答に無い鍵は文言
// 実行: pnpm test src/domains/core/messaging/components/MessagePreferenceChannel/index.test.tsx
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
let MessagePreferenceChannel: typeof import("./index").MessagePreferenceChannel;
before(async () => {
  ({ act } = await import("react"));
  ({ createRoot } = await import("react-dom/client"));
  ({ MessagePreferenceChannel } = await import("./index"));
});
after(() => dom.window.close());

const LINE_START = "/api/auth/connections/line/start?redirect_after=%2Fmypage%2Faccount%2Fnotifications";
const lineChannel = () => (preferences as { channels: Record<string, unknown>[] }).channels[1];
/** 応答のカテゴリー: via = 効いている行(cell = 本人の行)、ownOptedOut = 本人の行、lockedBy = 広い停止(own を足す時は 5 つ目) */
const cat = (key: string, label: string, optedOut = false, via: string | null = null, own = via === "cell") => ({
  key, label, description: null, optedOut, via, ownOptedOut: own, lockedBy: via !== null && via !== "cell" ? via : null,
});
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

const mount = async (props: { channelKey: string; showCategoryWide?: boolean } = { channelKey: "email" }) => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(createElement(MessagePreferenceChannel, props)));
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

test("並び: その送信チャンネルだけ > 種別の枠 > グループ(無い方が先)> カテゴリー。種別のスイッチ・全部の切り替え・ほかの送信チャンネルは無い", async () => {
  const view = await mount();
  order(view.container, ["メール", "アクティビティ", "いいね", "つながり", "フォロー", "プロモーション", "キャンペーン"]);
  assert.equal(byLabel(view.container, "プロモーション"), null, "種別のスイッチは無い");
  assert.equal(byLabel(view.container, "すべての通知を受け取らない"), null, "全部の切り替えは 1 段目");
  assert.doesNotMatch(text(view.container), /LINE/);
  await view.unmount();
});

test("1 マス: 押すと setCell。種別まるごとの下のカテゴリーは本人の状態のまま押せず、理由が出る", async () => {
  const view = await mount();
  await act(async () => byLabel(view.container, "いいねをメールで受け取る")!.click());
  const campaign = byLabel(view.container, "キャンペーンをメールで受け取る")!;
  assert.equal(campaign.checked, true, "本人は止めていない = 入のまま");
  assert.equal(campaign.disabled, true);
  assert.match(text(view.container), /まとめて受け取らない設定になっています/);
  assert.deepEqual(calls, [["cell", "likes", "email", false]]);
  await view.unmount();
});

test("広い停止の下で本人が切にしたマスは切のまま押せない", async () => {
  const p = preferences as { channels: { kinds: { groups: { categories: Record<string, unknown>[] }[] }[] }[] };
  Object.assign(p.channels[0].kinds[0].groups[0].categories[0], cat("likes", "いいね", true, "channel", true));
  const view = await mount();
  const likes = byLabel(view.container, "いいねをメールで受け取る")!;
  assert.equal(likes.checked, false);
  assert.equal(likes.disabled, true);
  assert.match(text(view.container), /この通知方法はまとめて受け取らない設定になっています/);
  await view.unmount();
});

test("カテゴリーまるごと: 既定は出さない / showCategoryWide で categories に在るカテゴリーの行に出て、押すと setCategoryWide", async () => {
  const plain = await mount();
  assert.equal(plain.container.querySelectorAll('[aria-label$="をすべての通知方法で受け取らない"]').length, 0);
  assert.doesNotMatch(text(plain.container), /このカテゴリーの全通知を無効化/);
  await plain.unmount();

  const view = await mount({ channelKey: "email", showCategoryWide: true });
  const toggles = view.container.querySelectorAll('[aria-label$="をすべての通知方法で受け取らない"]');
  assert.equal(toggles.length, 2, "likes と campaign(categories に無い follows には出ない)");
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
  const view = await mount({ channelKey: "line" });
  assert.match(text(view.container), /LINEで受け取るには連携が必要です/);
  assert.equal(view.container.querySelector(`a[href="${LINE_START}"]`)?.textContent, "LINEと連携する");
  assert.equal(byLabel(view.container, "LINEで受け取る"), null, "送信チャンネルのスイッチは無い");
  assert.equal(byLabel(view.container, "キャンペーンをLINEで受け取る"), null, "カテゴリーのスイッチも無い");
  assert.doesNotMatch(text(view.container), /宛先が登録されていません/);
  await view.unmount();
});

test("届かない(友だちでない・ブロック): スイッチを出さず案内の文 +［友だち追加・ブロック解除］(案内先が無ければ文だけ)", async () => {
  Object.assign(lineChannel(), { address: "unreachable", reachHref: "https://line.me/R/ti/p/@x" });
  const view = await mount({ channelKey: "line" });
  assert.match(text(view.container), /公式アカウントの友だち追加またはブロック解除をすると届きます/);
  const link = view.container.querySelector('a[href="https://line.me/R/ti/p/@x"]');
  assert.equal(link?.textContent, "友だち追加・ブロック解除");
  assert.equal(link?.getAttribute("target"), "_blank");
  assert.equal(byLabel(view.container, "LINEで受け取る"), null);
  await view.unmount();

  Object.assign(lineChannel(), { reachHref: null });
  const bare = await mount({ channelKey: "line" });
  assert.match(text(bare.container), /公式アカウントの友だち追加またはブロック解除をすると届きます/);
  assert.equal(bare.container.querySelector('a[href^="https://line.me"]'), null);
  await bare.unmount();
});

test("宛先が無く、送信チャンネルが自分の案内の文(connectTexts)を持つ: 共通の文の代わりに出す", async () => {
  const connectTexts = { required: "電話番号の確認が必要です", button: "電話番号を確認する", state: "確認が必要です" };
  Object.assign(lineChannel(), { address: "missing", connectHref: "/mypage/account/phone", connectTexts });
  const view = await mount({ channelKey: "line" });
  assert.match(text(view.container), /電話番号の確認が必要です/);
  assert.equal(view.container.querySelector('a[href="/mypage/account/phone"]')?.textContent, "電話番号を確認する");
  assert.doesNotMatch(text(view.container), /連携/);
  await view.unmount();
});

test("連携中で届く: 今のスイッチ。宛先が無く入口も無い送信チャンネルは注記 + スイッチ", async () => {
  Object.assign(lineChannel(), { address: "ready" });
  const view = await mount({ channelKey: "line" });
  assert.ok(byLabel(view.container, "LINEで受け取る"));
  assert.ok(byLabel(view.container, "キャンペーンをLINEで受け取る"));
  await view.unmount();

  Object.assign(lineChannel(), { address: "missing", connectHref: null });
  const noEntry = await mount({ channelKey: "line" });
  assert.match(text(noEntry.container), /宛先が登録されていません/);
  assert.ok(byLabel(noEntry.container, "LINEで受け取る"));
  await noEntry.unmount();
});

test("全部の停止の間: 送信チャンネル・カテゴリーまるごと・マスは本人の状態のまま押せない。全部を戻すと同じ状態のまま押せる", async () => {
  type Cat = Record<string, unknown> & { key: string; label: string; ownOptedOut: boolean };
  const p = preferences as { allOptedOut: boolean; categories: { key: string; optedOut: boolean }[]; channels: { kinds: { groups: { categories: Cat[] }[] }[] }[] };
  const each = (f: (c: Cat) => void) => {
    for (const ch of p.channels) for (const fr of ch.kinds) for (const gr of fr.groups) for (const c of gr.categories) f(c);
  };
  p.allOptedOut = true;
  p.categories[1].optedOut = true; // likes のカテゴリーまるごとは本人が止めている
  each((c) => Object.assign(c, cat(c.key, c.label, true, "all", c.key === "follows")));
  const locked = await mount({ channelKey: "email", showCategoryWide: true });
  assert.ok(byLabel(locked.container, "メールで受け取る")!.disabled);
  assert.equal(byLabel(locked.container, "メールで受け取る")!.checked, true, "送信チャンネルまるごとは本人が止めていない");
  assert.equal(byLabel(locked.container, "いいねをメールで受け取る")!.checked, true);
  assert.ok(byLabel(locked.container, "いいねをメールで受け取る")!.disabled);
  assert.equal(byLabel(locked.container, "フォローをメールで受け取る")!.checked, false, "本人が切にしたマス");
  assert.match(text(locked.container), /すべての通知を受け取らない設定になっています/);
  assert.equal(byLabel(locked.container, "いいねをすべての通知方法で受け取らない")!.checked, true, "本人のカテゴリーまるごと");
  assert.equal(byLabel(locked.container, "キャンペーンをすべての通知方法で受け取らない")!.checked, false);
  assert.ok(byLabel(locked.container, "いいねをすべての通知方法で受け取らない")!.disabled);
  await locked.unmount();

  p.allOptedOut = false;
  each((c) => Object.assign(c, cat(c.key, c.label, c.ownOptedOut, c.ownOptedOut ? "cell" : null)));
  const back = await mount({ channelKey: "email", showCategoryWide: true });
  assert.equal(byLabel(back.container, "メールで受け取る")!.disabled, false);
  assert.equal(byLabel(back.container, "フォローをメールで受け取る")!.checked, false, "本人の状態がそのまま");
  assert.equal(byLabel(back.container, "フォローをメールで受け取る")!.disabled, false);
  assert.equal(byLabel(back.container, "いいねをすべての通知方法で受け取らない")!.disabled, false);
  await back.unmount();
});

test("種別まるごとの下のカテゴリーまるごとは本人の状態のまま押せない", async () => {
  const view = await mount({ channelKey: "email", showCategoryWide: true });
  const campaignWide = byLabel(view.container, "キャンペーンをすべての通知方法で受け取らない")!;
  assert.equal(campaignWide.checked, false);
  assert.equal(campaignWide.disabled, true);
  assert.equal(byLabel(view.container, "いいねをすべての通知方法で受け取らない")!.disabled, false, "種別の違う activity は押せる");
  await view.unmount();
});

test("応答に無い鍵(中身の無い送信チャンネルも)は文言", async () => {
  const view = await mount({ channelKey: "push" });
  assert.match(text(view.container), /設定できる通知はありません/);
  await view.unmount();
});
