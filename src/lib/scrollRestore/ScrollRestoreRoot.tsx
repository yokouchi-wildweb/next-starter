"use client";

// src/lib/scrollRestore/ScrollRestoreRoot.tsx — 戻る・進むの後のスクロールの合わせ直しを始める部品(root の Provider の束に 1 回、D159)。
// 子を包まず何も描かない。合図(popstate・scroll)は mount の effect で付け、合わせ直しは popstate のその場で始まる(./restore.ts)

import { useEffect } from "react";

import { scrollRestoreConfig } from "./config";
import { currentHistoryEntryKey, markTraversal } from "./entryKey";
import { SCROLL_RESTORE_ATTR, startScrollRestore, type ScrollElement } from "./restore";

type PositionStore = Parameters<typeof startScrollRestore>[0]["storage"];

/** 何も覚えない保存先 */
const NO_STORE: PositionStore = { getItem: () => null, setItem: () => {} };

/**
 * 位置の保存先。ブラウザがサイトのデータの保存を止めていると、sessionStorage は読むだけで投げる(SecurityError)。
 * effect から投げると画面ごと外れるので、その時は覚えないだけにする(戻る・進むの目印は付く)
 */
function positionStore(): PositionStore {
  try {
    return window.sessionStorage;
  } catch {
    return NO_STORE;
  }
}

type Navigation = NonNullable<Parameters<typeof startScrollRestore>[0]["navigation"]>;

/** Navigation API(合図を受けられる物だけ。無い環境は popstate の capture の段だけで記す) */
function navigationApi(): Navigation | undefined {
  const navigation = (window as unknown as { navigation?: Partial<Navigation> }).navigation;
  return typeof navigation?.addEventListener === "function" && typeof navigation.removeEventListener === "function"
    ? (navigation as Navigation)
    : undefined;
}

/** 何も描かない(覚えと合わせ直しを 1 回始める) */
export function ScrollRestoreRoot(): null {
  useEffect(
    () =>
      startScrollRestore({
        win: window as unknown as Parameters<typeof startScrollRestore>[0]["win"],
        marked: () => [...document.querySelectorAll(`[${SCROLL_RESTORE_ATTR}]`)] as unknown as ScrollElement[],
        isDocumentTarget: (target) => target === document || target === window || target === document.documentElement,
        storage: positionStore(),
        entryKey: () => currentHistoryEntryKey() ?? window.location.href,
        markTraversal,
        navigation: navigationApi(),
        now: () => performance.now(),
        timeoutMs: scrollRestoreConfig.restoreTimeoutMs,
      }),
    [],
  );
  return null;
}
