// scripts/structure/user-menu/inspect.ts
// 利用者側の枠のメニューの行き先の点検(純関数。ファイルを読まない: 集めるのは ./collect.ts)。
// 内部の住所('/' で始まる物。'//' と外部 URL は見ない)にページが無ければ 1 件。閉じた機能の住所はページがあるので通る(描く時に外れる)

import { pathOf, ROUTE_MAP, routeExists } from "../routes/pages";

/** 行き先 1 つ: 直すファイル・設定の場所(鍵の並び)・項目の表示名・住所 */
export type MenuTarget = { file: string; at: string; label?: string; href: string };

type MenuNode = {
  readonly key: string;
  readonly label?: string;
  readonly href?: string | null;
  readonly children?: readonly MenuNode[];
  readonly menu?: readonly MenuNode[];
};

/** 項目の木(子 children・アクション menu を含む)の行き先を並べる */
export const targetsOf = (file: string, at: string, items: readonly MenuNode[]): MenuTarget[] =>
  items.flatMap((item) => {
    const here = `${at} の ${item.key}`;
    return [
      ...(item.href ? [{ file, at: here, label: item.label, href: item.href }] : []),
      ...targetsOf(file, here, [...(item.children ?? []), ...(item.menu ?? [])]),
    ];
  });

/** 点検(空 = 通る)。1 件 1 行。isPublicFile = 画面でなく public/ のファイルか */
export const checkUserMenu = (
  targets: readonly MenuTarget[],
  routePaths: readonly string[],
  isPublicFile: (path: string) => boolean = () => false,
): string[] =>
  targets
    .filter(({ href }) => href.startsWith("/") && !href.startsWith("//") && !routeExists(href, routePaths) && !isPublicFile(pathOf(href)))
    .map(({ file, at, label, href }) => `${file}: ${at}${label ? `(${label})` : ""}の住所 ${href} のページが ${ROUTE_MAP} に無い`);
