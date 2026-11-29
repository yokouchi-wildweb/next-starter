# DOWNSTREAM NOTICE id:20261129-100838-live-vercel-repo-json
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:qc/kagerou/o/20261129-100536-live-vercel-repo-json | commit:- (this commit)
date: 2026-11-29T10:08:38+09:00
severity: info
checkpoint: live-vercel-repo-json
change: pnpm live (scripts/operations/deploy) and pnpm ops vercel accept a checkout linked through Vercel's repository-level link .vercel/repo.json (vercel link --repo) as well as .vercel/project.json: the deploy copies whichever link files exist into the exported commit tree (repo.json at the tree root, so the vercel CLI takes it as the repo root and picks the project by directory), and the ops entry's prerequisite check passes with either. One list and reader: VERCEL_LINK_FILES / vercelLinkFiles in scripts/operations/vercel/lib.vercel.mjs
why: a checkout with only .vercel/repo.json had no link in the exported tree, so the production deploy could not find its project (boardgame-site, 2026-11-29: worked around by writing .vercel/project.json by hand)
required_actions: none. A fork that wrote .vercel/project.json by hand only for this may delete it again and keep its .vercel/repo.json (both files are git-ignored local links)
verify: in a checkout with only .vercel/repo.json, pnpm live gets past the link step (the exported tree holds .vercel/repo.json); pnpm ops vercel status no longer says the checkout is not linked
manual_steps: -
refs: scripts/operations/deploy/lib.ts (exportCommitTree), scripts/operations/vercel/lib.vercel.mjs (VERCEL_LINK_FILES, vercelLinkFiles), scripts/operations/deploy/lib.test.ts, scripts/operations/vercel/lib.vercel.test.mjs, scripts/operations/vercel/README.md
notes: a repo.json with several projects matching the root still makes the vercel CLI ask which one (non-interactive deploys then fail at vercel, not at the link step); keep one project with directory "." for the checkout you deploy
