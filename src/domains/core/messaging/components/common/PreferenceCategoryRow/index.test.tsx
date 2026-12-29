// 好みの部品の検査(props だけの部品: PreferenceCategoryRow・PreferenceChannelSection・PreferenceKindFrame・PreferenceGroupHeading・
// PreferenceCategoryWideToggle。jsdom の上で描く。棚の Link は偽物)。
// 実行: pnpm test src/domains/core/messaging/components/common/PreferenceCategoryRow/index.test.tsx
// (package.json に type: module が無いので tsx は CJS として読む = top-level await 不可 → before() で import)
import { after, before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createElement, type ReactElement } from "react";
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
mock.module("@/components/Navigation/Link", {
  namedExports: { Link: ({ href, children }: { href: string; children: unknown }) => createElement("a", { href }, children as never) },
});

let act: typeof import("react").act;
let createRoot: typeof import("react-dom/client").createRoot;
let parts: {
  row: typeof import("./index");
  section: typeof import("../PreferenceChannelSection");
  frame: typeof import("../PreferenceKindFrame");
  group: typeof import("../PreferenceGroupHeading");
  wide: typeof import("../PreferenceCategoryWideToggle");
};
before(async () => {
  ({ act } = await import("react"));
  ({ createRoot } = await import("react-dom/client"));
  parts = {
    row: await import("./index"),
    section: await import("../PreferenceChannelSection"),
    frame: await import("../PreferenceKindFrame"),
    group: await import("../PreferenceGroupHeading"),
    wide: await import("../PreferenceCategoryWideToggle"),
  };
});
after(() => dom.window.close());

const render = async (element: ReactElement) => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(element));
  return { container, unmount: () => act(async () => root.unmount()) };
};
const input = (c: HTMLElement, label: string) => c.querySelector(`[aria-label="${label}"]`) as HTMLInputElement;
/** via = 効いている行(cell = 本人の行)。own = 本人の行(既定 via が cell の時)、lockedBy = cell 以外の via */
const cat = (optedOut: boolean, via: string | null, own = via === "cell") =>
  ({ key: "likes", label: "いいね", description: "反応の知らせ", optedOut, via, ownOptedOut: own, lockedBy: via !== null && via !== "cell" ? via : null }) as never;

test("PreferenceCategoryRow: 入 = 本人が受け取る、押すと onChange(!今)。広い停止の下は本人の状態のまま押せず理由", async () => {
  const changes: boolean[] = [];
  const on = await render(createElement(parts.row.PreferenceCategoryRow, { category: cat(false, null), channelLabel: "メール", onChange: (v: boolean) => changes.push(v) }));
  assert.match(on.container.textContent ?? "", /反応の知らせ/);
  await act(async () => input(on.container, "いいねをメールで受け取る").click());
  assert.deepEqual(changes, [false]);
  await on.unmount();

  const own = await render(createElement(parts.row.PreferenceCategoryRow, { category: cat(true, "cell"), channelLabel: "メール", onChange: () => {} }));
  assert.equal(input(own.container, "いいねをメールで受け取る").checked, false);
  assert.equal(input(own.container, "いいねをメールで受け取る").disabled, false, "本人の行だけなら押せる");
  await own.unmount();

  for (const [via, reason] of [
    ["kind", "まとめて受け取らない設定になっています"],
    ["category", "このカテゴリーはすべての通知方法で受け取らない設定になっています"],
    ["channel", "この通知方法はまとめて受け取らない設定になっています"],
    ["all", "すべての通知を受け取らない設定になっています"],
  ] as const) {
    for (const ownOff of [false, true]) {
      const view = await render(createElement(parts.row.PreferenceCategoryRow, { category: cat(true, via, ownOff), channelLabel: "メール", onChange: () => {} }));
      assert.match(view.container.textContent ?? "", new RegExp(reason));
      assert.equal(input(view.container, "いいねをメールで受け取る").disabled, true, via);
      assert.equal(input(view.container, "いいねをメールで受け取る").checked, !ownOff, `${via}: 本人の状態のまま`);
      await view.unmount();
    }
  }
});

test("PreferenceChannelSection: 題・送信チャンネルまるごと(入 = 受け取る)・children(届く宛先がある)", async () => {
  const stops: boolean[] = [];
  const view = await render(
    createElement(
      parts.section.PreferenceChannelSection,
      { channel: { key: "line", label: "LINE", address: "ready", connectHref: "/link", reachHref: null, optedOut: false }, onChannelWideChange: (v: boolean) => stops.push(v) },
      createElement("p", null, "CHILD"),
    ),
  );
  assert.match(view.container.textContent ?? "", /LINE/);
  assert.match(view.container.textContent ?? "", /CHILD/);
  assert.equal(view.container.querySelector('a[href="/link"]'), null, "届く時は連携の案内を出さない");
  await act(async () => input(view.container, "LINEで受け取る").click());
  assert.deepEqual(stops, [true]);
  await view.unmount();
});

test("PreferenceChannelSection: 宛先が無く入口がある = 文 + 連携のボタン(スイッチ・children 無し)/ 届かない = 文 + 案内先のボタン", async () => {
  const missing = await render(
    createElement(
      parts.section.PreferenceChannelSection,
      { channel: { key: "line", label: "LINE", address: "missing", connectHref: "/link", reachHref: null, optedOut: false }, onChannelWideChange: () => {} },
      createElement("p", null, "CHILD"),
    ),
  );
  assert.match(missing.container.textContent ?? "", /LINEで受け取るには連携が必要です/);
  assert.equal(missing.container.querySelector('a[href="/link"]')?.textContent, "LINEと連携する");
  assert.doesNotMatch(missing.container.textContent ?? "", /CHILD/);
  assert.equal(missing.container.querySelector('[aria-label="LINEで受け取る"]'), null);
  await missing.unmount();
  const unreachable = await render(
    createElement(parts.section.PreferenceChannelSection, {
      channel: { key: "line", label: "LINE", address: "unreachable", connectHref: "/link", reachHref: "https://line.me/R/ti/p/@x", optedOut: false },
      onChannelWideChange: () => {},
    }),
  );
  assert.match(unreachable.container.textContent ?? "", /公式アカウントの友だち追加またはブロック解除をすると届きます/);
  assert.equal(unreachable.container.querySelector('a[href="https://line.me/R/ti/p/@x"]')?.textContent, "友だち追加・ブロック解除");
  await unreachable.unmount();
});

test("PreferenceChannelSection: 全部の停止の間(stoppedByAll)は本人の状態のまま押せない・理由を出す", async () => {
  const channel = { key: "email", label: "メール", address: "ready" as const, connectHref: null, reachHref: null, optedOut: false };
  const free = await render(createElement(parts.section.PreferenceChannelSection, { channel, onChannelWideChange: () => {} }));
  assert.equal(input(free.container, "メールで受け取る").checked, true);
  assert.equal(input(free.container, "メールで受け取る").disabled, false);
  assert.doesNotMatch(free.container.textContent ?? "", /すべての通知を受け取らない設定になっています/);
  await free.unmount();
  const all = await render(createElement(parts.section.PreferenceChannelSection, { channel, stoppedByAll: true, onChannelWideChange: () => {} }));
  assert.equal(input(all.container, "メールで受け取る").checked, true, "本人は止めていない");
  assert.equal(input(all.container, "メールで受け取る").disabled, true);
  assert.match(all.container.textContent ?? "", /すべての通知を受け取らない設定になっています/);
  await all.unmount();
  const own = await render(createElement(parts.section.PreferenceChannelSection, { channel: { ...channel, optedOut: true }, stoppedByAll: true, onChannelWideChange: () => {} }));
  assert.equal(input(own.container, "メールで受け取る").checked, false, "本人が止めた");
  assert.equal(input(own.container, "メールで受け取る").disabled, true);
  await own.unmount();
});

test("PreferenceKindFrame は見出しだけ(スイッチ無し)、PreferenceGroupHeading は null で何も描かない", async () => {
  const frame = await render(createElement(parts.frame.PreferenceKindFrame, { label: "キャンペーン情報" }, createElement("p", null, "ROWS")));
  assert.match(frame.container.textContent ?? "", /キャンペーン情報ROWS/);
  assert.equal(frame.container.querySelector("input"), null);
  await frame.unmount();
  const none = await render(createElement(parts.group.PreferenceGroupHeading, { label: null }));
  assert.equal(none.container.innerHTML, "");
  await none.unmount();
  const named = await render(createElement(parts.group.PreferenceGroupHeading, { label: "つながり" }));
  assert.match(named.container.textContent ?? "", /つながり/);
  await named.unmount();
});

test("PreferenceCategoryWideToggle: 入 = 止めている、押すと onChange(!今)", async () => {
  const stops: boolean[] = [];
  const view = await render(createElement(parts.wide.PreferenceCategoryWideToggle, { categoryLabel: "いいね", stopped: false, onChange: (v: boolean) => stops.push(v) }));
  assert.match(view.container.textContent ?? "", /このカテゴリーの全通知を無効化/);
  await act(async () => input(view.container, "いいねをすべての通知方法で受け取らない").click());
  assert.deepEqual(stops, [true]);
  await view.unmount();
});

test("PreferenceCategoryWideToggle: 広い停止の間(stoppedByAll)は本人の状態のまま押せない", async () => {
  for (const stopped of [false, true]) {
    const view = await render(createElement(parts.wide.PreferenceCategoryWideToggle, { categoryLabel: "いいね", stopped, stoppedByAll: true, onChange: () => {} }));
    assert.equal(input(view.container, "いいねをすべての通知方法で受け取らない").checked, stopped);
    assert.equal(input(view.container, "いいねをすべての通知方法で受け取らない").disabled, true);
    await view.unmount();
  }
});
