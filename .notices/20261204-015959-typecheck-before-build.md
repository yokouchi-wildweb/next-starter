# DOWNSTREAM NOTICE id:20261204-015959-typecheck-before-build
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:main | commit:(this commit)
date: 2026-12-04T01:59:59+09:00
severity: info
checkpoint: typecheck-before-build
change: next build no longer type-checks (next.config.core.ts `typescript: { ignoreBuildErrors: true }`, D386); pnpm build runs the type check once before next build as the build-phase checker scripts/structure/typecheck (the same command as pnpm typecheck: next typegen && tsc -p tsconfig.typecheck.json, after the other build checks). A type error still stops pnpm build before next build starts (Vercel runs pnpm build). Measured on 2 cores (CI=1, pnpm run build whole, tree PSS peak): 190 s 4479 MB → 174 s 3309 MB
why: the build's memory peak was next build's TypeScript step overlapping the build work; the type check alone is lighter and the guard stays the same
required_actions: none
verify: `pnpm build` prints `phases: structure/typecheck: check 通る` before next build, and next build prints `Skipping validation of types`
manual_steps: -
refs: scripts/structure/typecheck/check.mjs; next.config.core.ts (D386 note); node_modules/next/dist/docs/01-app/03-api-reference/05-config/02-typescript.md
notes: a fork builds with pnpm build (every fork's build line is upstream's) → nothing to do. A fork's own CI or script that calls `next build` directly now builds without a type check → run `pnpm typecheck` before it (find: `git grep -nE "next build" -- .github scripts ':!node_modules'` and any deploy script of your own). A fork whose own next.config.ts sets `typescript` itself: keep ignoreBuildErrors true (false type-checks a second time inside next build)
