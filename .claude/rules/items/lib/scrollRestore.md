---
paths:
  - "src/lib/scrollRestore/**"
  - "src/config/lib/scrollRestore.config.ts"
---
# lib/scrollRestore
what: ScrollRestoreRoot (@/lib/scrollRestore, placed once in src/wiring/AppProviders.tsx) puts window and every element marked data-scroll-restore back to the position remembered for that history entry on back / forward | isHistoryTraversal() / currentHistoryEntryKey() tell code that reuses data only on back / forward
use: always
change: counterpart = src/config/lib/scrollRestore.config.ts (restoreTimeoutMs)
rules:
using:
- mark_inner_box: an inner scroll box that should come back carries `data-scroll-restore="<name>"` (SCROLL_RESTORE_ATTR) on the scrolling element | same names are told apart by document order | an unmarked box just does not come back
- no_own_restore: never write your own back-scroll code (popstate + scrollTo, history.scrollRestoration = "manual") | history.scrollRestoration stays auto and history.state is never written
- traversal_mark: data reused only on back / forward reads isHistoryTraversal(), never an own popstate flag
editing:
- mark_before_router: the traversal mark is set before every other popstate listener (Navigation API navigate traverse, else popstate capture) | React renders popstate updates synchronously, so a later mark misses the rebuilt screen's mount
- env_passed_in: restore.ts takes its environment (window, storage, entry key) as an argument so its tests run without a DOM
read: what it is → Overview | marking a box → Usage | entry, helpers, config → API | timeout → Extension | timing, the mark, what it never touches → Internals
