// src/lib/scrollRestore — 戻る・進むの後のスクロールの合わせ直し(D157・D158・D159)。中身: ./README.md
// 部品 ScrollRestoreRoot("use client"、root の Provider の束 src/wiring/AppProviders.tsx に 1 回)もこの入口から出す

export { scrollRestoreConfig, scrollRestoreConfigDef } from "./config";
export type { ScrollRestoreConfig, ScrollRestoreOverride } from "./config";
export { currentHistoryEntryKey, isHistoryTraversal } from "./entryKey";
export { SCROLL_RESTORE_ATTR } from "./restore";
export { ScrollRestoreRoot } from "./ScrollRestoreRoot";
