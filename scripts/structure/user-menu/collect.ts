// scripts/structure/user-menu/collect.ts
// 利用者側の枠のメニューの行き先を集める(読むだけ): 合成済みの設定のヘッダー・ボトムナビ・フッターのリンク・SNS・ロゴ・ログアウトの後と、点 userMenuItems の差した項目。
// 判定は ./inspect.ts

import { existsSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

import { userLayoutConfig } from "@/app/(user)/_layout/config";
import { userLayoutUiConfig } from "@/app/(user)/_layout/config.ui";
import { userMenuItems } from "@/app/(user)/_layout/extensions/userMenuItems";

import { type MenuTarget, targetsOf } from "./inspect";

const REPO_ROOT = resolve(process.cwd());
/** 直すファイル: 上書きは持ち主だけが読む(lint config-overrides/owner-reads-only)ので、どちらが値を持つかは見ずに両方を名指しする */
const settingFile = (override: string, owner: string): string =>
  `src/config/layout/${override}(そこに無ければ既定の src/app/(user)/_layout/${owner})`;
const UI = settingFile("user.ui.config.ts", "config.ui.ts");
const VALUE = settingFile("user.config.ts", "config.ts");

/** 差した項目のファイル(生成の一覧はドメイン名と項目名だけを持つ。見つからなければ名前で示す) */
const plugFile = (domain: string | null, name: string): string => {
  const homes = domain === null ? [] : [`src/domains/${domain}`, `src/domains/core/${domain}`];
  const files = homes.flatMap((home) => [".ts", ".tsx", "/index.ts", "/index.tsx"].map((end) => `${home}/plugs/userMenuItems/${name}${end}`));
  return files.find((file) => existsSync(join(REPO_ROOT, file))) ?? `plugs/userMenuItems/${name}`;
};

export function readMenuTargets(): MenuTarget[] {
  const ui = (at: string, items: Parameters<typeof targetsOf>[2]) => targetsOf(UI, at, items);
  const value = (at: string, href: string): MenuTarget => ({ file: VALUE, at, href });
  const { header, bottomMenu, footer } = userLayoutUiConfig;
  return [
    ...ui("header.authenticatedMenuItems", header.authenticatedMenuItems),
    ...ui("header.guestMenuItems", header.guestMenuItems),
    ...ui("bottomMenu.authenticatedMenuItems", bottomMenu.authenticatedMenuItems),
    ...ui("bottomMenu.guestMenuItems", bottomMenu.guestMenuItems),
    ...ui("footer.sns.links", footer.sns.links),
    ...targetsOf(VALUE, "footer.links", userLayoutConfig.footer.links),
    value("header.logoLink", userLayoutConfig.header.logoLink),
    value("header.logout.redirectTo", userLayoutConfig.header.logout.redirectTo),
    ...userMenuItems.flatMap(({ domain, name, plug }) => targetsOf(plugFile(domain, name), plug.menu, [plug.entry])),
  ];
}

/** public/ のファイルか(ページでなくファイルを開くリンク) */
export const isPublicFile = (path: string): boolean => {
  const full = join(REPO_ROOT, "public", decodeURIComponent(path));
  return existsSync(full) && statSync(full).isFile();
};
