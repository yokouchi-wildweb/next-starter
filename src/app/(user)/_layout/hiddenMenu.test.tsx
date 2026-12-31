// 閉じた機能への項目がメニューとフッターに跡を残さないことの検査: ヘッダー・ボトムナビ・フッターは本物を描き、
// 設定(config・config.ui)・差した項目・セッションだけを偽にする。隠す判定は棚の Link の口に渡す(アプリでは門番が渡す)。
// 実行: pnpm test 'src/app/(user)/_layout/hiddenMenu.test.tsx'
import { before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createElement, type ReactNode } from "react";

import { dropHiddenItems } from "./hooks/dropHiddenItems";

const here = (path: string) => pathToFileURL(join(__dirname, path)).href;
const Icon = () => createElement("x-icon");
const isHidden = (href: string) => href.startsWith("/closed");

const header = { guestMenuItems: [] as unknown[], authenticatedMenuItems: [] as unknown[], logout: { icon: Icon } };
const bottomMenu = { guestMenuItems: [] as unknown[], authenticatedMenuItems: [] as unknown[] };
const sns = { links: [] as unknown[] };
const footer = {
  enabled: true,
  visibility: { sp: true, pc: true },
  sns: { enabled: true },
  linksEnabled: true,
  links: [] as unknown[],
  linkSeparator: "|",
  copyright: { enabled: true, year: "2025", format: "simple", customText: "" },
};
mock.module("next/navigation", { namedExports: { usePathname: () => "/", useRouter: () => ({ push: () => {} }) } });
mock.module(here("./config.ts"), {
  namedExports: {
    userLayoutConfig: {
      header: { logoLink: "/", menuIconsEnabled: false, logout: { show: true, label: "ログアウト", redirectTo: "/login" } },
      bottomMenu: { height: 64, activeColorType: "accent" },
      footer,
    },
  },
});
mock.module(here("./config.ui.ts"), { namedExports: { userLayoutUiConfig: { header, bottomMenu, footer: { sns } } } });
mock.module(here("./hooks/usePluggedMenuItems.ts"), { namedExports: { usePluggedMenuItems: () => [] } });
mock.module("@/app/_layout/useFrameSession", {
  namedExports: { useFrameSession: () => ({ useSession: () => ({ isAuthenticated: false }), useLogout: () => ({ logout: async () => {}, isLoading: false }) }) },
});

let html: (node: ReactNode) => string;
let UserFooter: typeof import("./Footer").UserFooter;
let DefaultBottomNav: typeof import("./BottomNav/DefaultBottomNav").DefaultBottomNav;
let useHeaderNavItems: typeof import("./hooks").useHeaderNavItems;
before(async () => {
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { LinkVisibilityProvider } = await import("@/components/Navigation/Link");
  html = (node) => renderToStaticMarkup(<LinkVisibilityProvider isHidden={isHidden}>{node}</LinkVisibilityProvider>);
  ({ UserFooter } = await import("./Footer"));
  ({ DefaultBottomNav } = await import("./BottomNav/DefaultBottomNav"));
  ({ useHeaderNavItems } = await import("./hooks"));
});

const link = (key: string, href: string) => ({ key, label: key, href, icon: Icon });

test("外し方: 子とアクションも外す。全部消えた親は外し、行き先だけ閉じた親は見出しとして残す", () => {
  const open = { key: "open", href: "/open" };
  const closed = { key: "closed", href: "/closed" };
  assert.deepEqual(dropHiddenItems([open, closed], isHidden), [open]);
  assert.deepEqual(dropHiddenItems([{ key: "p", children: [open, closed] }], isHidden), [{ key: "p", children: [open] }]);
  assert.deepEqual(dropHiddenItems([{ key: "p", children: [closed] }], isHidden), []);
  assert.deepEqual(dropHiddenItems([{ key: "p", href: "/open", children: [closed] }], isHidden), [{ key: "p", href: "/open", children: [] }]);
  assert.deepEqual(dropHiddenItems([{ key: "p", href: "/closed", children: [open] }], isHidden), [{ key: "p", href: undefined, children: [open] }]);
  assert.deepEqual(dropHiddenItems([{ key: "m", menu: [open, closed] }, { key: "n", menu: [closed] }], isHidden), [{ key: "m", menu: [open] }]);
  assert.deepEqual(dropHiddenItems([{ key: "label", href: undefined }], isHidden), [{ key: "label", href: undefined }]);
});

test("ヘッダー: 閉じた機能への項目は一覧に入らない(全部閉じていれば空 = ナビを描かない)", () => {
  const Probe = () => useHeaderNavItems().map((item) => item.key).join(",");
  const keys = () => html(<Probe />);
  header.guestMenuItems = [link("home", "/"), link("shop", "/closed")];
  assert.equal(keys(), "home");
  header.guestMenuItems = [link("shop", "/closed")];
  assert.equal(keys(), "");
});

test("ボトムナビ: 閉じた項目は外れ、全部閉じていれば帯もスペーサーも描かない", () => {
  bottomMenu.guestMenuItems = [link("home", "/"), link("shop", "/closed")];
  const some = html(<DefaultBottomNav />);
  assert.equal(some.split('data-slot="bottom-nav-item"').length - 1, 1);
  bottomMenu.guestMenuItems = [link("shop", "/closed"), { type: "menu", key: "create", label: "作成", icon: Icon, menu: [link("post", "/closed/new")] }];
  assert.equal(html(<DefaultBottomNav />), "");
});

test("フッター: 閉じたリンクの区切りが残らない。SNS が空なら行を描かず、描く行が無ければ帯ごと描かない", () => {
  footer.links = [link("terms", "/terms"), link("privacy", "/privacy"), link("shop", "/closed")];
  const some = html(<UserFooter />);
  assert.equal(some.split(">|<").length - 1, 1);
  assert.ok(!some.includes('target="_blank"'));
  footer.links = [link("shop", "/closed")];
  assert.ok(html(<UserFooter />).includes("© 2025"));
  footer.copyright.enabled = false;
  assert.equal(html(<UserFooter />), "");
  sns.links = [link("x", "https://x.com/acme")];
  assert.ok(html(<UserFooter />).includes("https://x.com/acme"));
});
