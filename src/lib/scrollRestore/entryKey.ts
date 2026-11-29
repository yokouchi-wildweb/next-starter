// src/lib/scrollRestore/entryKey.ts
//
// 履歴の項目の目印(D158): navigation.currentEntry.key、Navigation API の無い環境は URL(location.href)。history.state には書かない。
// スクロールの復元(./restore.ts)と、戻る・進むの時だけデータを使い回す呼び手(useInfiniteScrollQuery、D160)が同じ目印を使う

type NavigationLike = { currentEntry?: { key?: string } | null };

/** 今の履歴の項目の鍵。server では null */
export function currentHistoryEntryKey(): string | null {
  if (typeof window === "undefined") return null;
  const navigation = (window as unknown as { navigation?: NavigationLike }).navigation;
  return navigation?.currentEntry?.key ?? window.location.href;
}

/** 戻る・進む(popstate)で入った項目の鍵(最後の 1 つ) */
let traversedKey: string | null = null;

/** popstate を受けた今の項目を記す(./restore.ts が合図のその場で呼ぶ) */
export function markTraversal(key: string): void {
  traversedKey = key;
}

/**
 * 今の項目に戻る・進むで入ったか(リンク・push・replace・最初の読み込みは false)。
 * 鍵で比べるので、同じ項目に居る間は true のまま、別の項目へ移れば false
 */
export function isHistoryTraversal(): boolean {
  const key = currentHistoryEntryKey();
  return key !== null && key === traversedKey;
}
