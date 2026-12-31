// src/app/(user)/_layout/hooks/dropHiddenItems.ts
// 閉じた機能へのメニュー項目を、数える前に外す(純粋な関数。ヘッダー・ボトムナビ・フッターのリンクの 3 つのフックが使う)。
// 判定は棚の Link と同じ物(useLinkHiddenJudge)を渡す。Link だけに任せると、項目の数(空なら枠ごと描かない)・区切り・押して移動するメニューに閉じた項目が残る。
// - 子(children)とアクション(menu)も外す。子が全部消えて自分の行き先も無い項目は、項目ごと外す
// - 自分の行き先だけが閉じていて子が残る項目は、行き先の無い見出しとして残す

type MenuNode = {
  readonly href?: string | null;
  readonly children?: readonly MenuNode[];
  readonly menu?: readonly MenuNode[];
};

export const dropHiddenItems = <T extends MenuNode>(items: readonly T[], isHidden: (href: string) => boolean): T[] =>
  items.flatMap((item): T[] => {
    const hidden = typeof item.href === "string" && isHidden(item.href);
    const slot = item.children?.length ? "children" : item.menu?.length ? "menu" : null;
    if (slot === null) return hidden ? [] : [item];
    const rest = dropHiddenItems(item[slot] ?? [], isHidden);
    if (rest.length === 0 && (hidden || !item.href)) return [];
    return [{ ...item, [slot]: rest, ...(hidden ? { href: undefined } : {}) }];
  });
