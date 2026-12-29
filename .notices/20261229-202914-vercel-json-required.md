# DOWNSTREAM NOTICE id:20261229-202914-vercel-json-required
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:main | commit:(this commit)
date: 2026-12-29T20:29:14+09:00
severity: action-required
checkpoint: vercel-json-required
resolves: 20261229-201512-vercel-json-required
change: vercel.json and repo.json vercel.plan are now required in every repo (every fork deploys to Vercel; a repo not deployed yet holds them too, no Vercel link or env needed). vercel.json is a required type 5 self file (src/lib/forkOwnership/self.mjs SELF_REQUIRED; SELF_OPTIONAL is removed). A missing vercel.json or vercel.plan fails pnpm workflow ownership check (self-missing) and pnpm check cron (ship / deploy / named runs; the build phase still checks only on Vercel), and pnpm generate cron stops — each names `pnpm workflow repo-json set vercel.plan <hobby|pro>` and `pnpm generate cron`. The skips for a repo without them are gone (pnpm generate, the /flux segment rebuild, pnpm check cron, cronWiring.test). @/lib/cron: checkVercelCrons(crons, tasks, declaredPlan) takes a required plan and inferCronPlan is removed. Rules: core/change.md 5 self, core/design.md self_files vercel.json, core/generated.md vercel_json, CLAUDE.md ITEMS cron_wiring, items/lib/cron.md vercel_plan say required
why: the rules said a repo not on Vercel holds no vercel.json, so a fork (88-base) deleted it on take-in and read later cron notices as nothing to do; its deploy would have run without its scheduled jobs. Every fork of next-starter deploys to Vercel (the human's decision)
required_actions:
1. a fork without vercel.plan in repo.json: `pnpm workflow repo-json set vercel.plan <hobby|pro>` (the Vercel contract: Pro = pro, free = hobby)
2. a fork without vercel.json (or after step 1): `pnpm generate cron`, then commit vercel.json and repo.json
3. code of your own that calls checkVercelCrons with null or imports inferCronPlan from @/lib/cron: pass the declared plan (readVercelPlan) and drop inferCronPlan (find: `git grep -n "inferCronPlan\|checkVercelCrons" -- src scripts ':!src/lib/cron'`); none → nothing to do
verify: pnpm workflow ownership check reports no self-missing vercel.json; pnpm check cron prints `vercel.json の cron 配線 OK`
manual_steps: -
refs: src/lib/forkOwnership/self.mjs; scripts/structure/cron/check.ts; scripts/structure/cron/generate.ts; src/lib/cron/vercelCrons.ts; .claude/rules/core/design.md self_files; .claude/rules/items/lib/cron.md vercel_plan
notes: a fork that already holds both has nothing to do. vercel.json stays type 5 self: a take-in keeps the fork's version and only rebuilds its crons part. Until steps 1-2 are done, the segment rebuild (pnpm generate cron) and pnpm check cron stop with those two commands
