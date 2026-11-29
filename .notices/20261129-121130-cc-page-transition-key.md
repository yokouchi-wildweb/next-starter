# DOWNSTREAM NOTICE id:20261129-121130-cc-page-transition-key
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261103-144009-cache-components-adoption.2 | commit:- (this commit)
date: 2026-11-29T12:11:30+09:00
severity: info
checkpoint: cc-page-transition-key
fixes: 20261121-193347-cc-enable
pick: -
change: PageTransition (@/components/Animation/PageTransition) keys its child and picks the slide direction by the segments below the layout that renders it (useSelectedLayoutSegments, route groups not counted for depth) instead of usePathname; props and usage unchanged
why: with cacheComponents a left frame stays hidden in <Activity>; a pathname key added a second child inside the hidden mypage frame on every move outside it, so coming back drew the page body twice (two h1, dev and production build, 375 and 1280)
required_actions: none
verify: `pnpm typecheck` passes including upstream _screen/* default screens even where your page.tsx points to _components/; a failure there = your fork's core edit is not backward compatible (CLAUDE.md CORE_FILES fork_core_edit_compat) — fix the core side, do not edit the upstream Screen; `pnpm test src/components/Animation/PageTransition/PageTransition.test.tsx` passes; open /mypage, follow a link outside the mypage frame (e.g. /), go back: one h1
manual_steps: -
refs: src/components/Animation/PageTransition/index.tsx, src/components/Animation/PageTransition/README.md Internals, orders 126 127 of build build-20261103-144009-cache-components-adoption.2
notes:
- no fork code change: every fork use measured on the 5 forks' HEAD sits in a layout (`git grep -l "<PageTransition" -- src ':!src/components/Animation/**'`: boardgame-site and oripa-do mypage/_layout/MyPageLayout.replace.tsx, oripa-do (user)/(protected)/result/[batchId]/layout.tsx, upstream MyPageLayout.tsx in 88-base, TriQ, next-vnx), where the layout's segments change only on moves inside it. A use outside a layout (a page or a part) would key by the segments of the nearest layout above it; keep PageTransition in a layout as its README says.
- the key had been the pathname since 2026-02; the duplicate appears only since cacheComponents (20261121-193347-cc-enable) keeps left frames hidden instead of unmounting them.
