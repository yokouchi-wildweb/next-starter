"use client";

// src/lib/scrollRestore/ScrollRestoreRoot.tsx — 戻る・進むの後のスクロールの合わせ直しを始める部品(root の Provider の束に 1 回、D159)。
// 子を包まず何も描かない。合図(popstate・scroll)は mount の effect で付け、合わせ直しは popstate のその場で始まる(./restore.ts)

import { useEffect } from "react";

import { scrollRestoreConfig } from "./config";
import { currentHistoryEntryKey, markTraversal } from "./entryKey";
import { SCROLL_RESTORE_ATTR, startScrollRestore, type ScrollElement } from "./restore";

/** 何も描かない(覚えと合わせ直しを 1 回始める) */
export function ScrollRestoreRoot(): null {
  useEffect(
    () =>
      startScrollRestore({
        win: window as unknown as Parameters<typeof startScrollRestore>[0]["win"],
        marked: () => [...document.querySelectorAll(`[${SCROLL_RESTORE_ATTR}]`)] as unknown as ScrollElement[],
        isDocumentTarget: (target) => target === document || target === window || target === document.documentElement,
        storage: window.sessionStorage,
        entryKey: () => currentHistoryEntryKey() ?? window.location.href,
        markTraversal,
        now: () => performance.now(),
        timeoutMs: scrollRestoreConfig.restoreTimeoutMs,
      }),
    [],
  );
  return null;
}
