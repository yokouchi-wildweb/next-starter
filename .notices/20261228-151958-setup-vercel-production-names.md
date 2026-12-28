# DOWNSTREAM NOTICE id:20261228-151958-setup-vercel-production-names
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261106-115003-fork-init-redesign.1-setup | commit:067ff2342
date: 2026-12-28T15:19:58+09:00
severity: info
checkpoint: setup-vercel-production-names
change: on a Vercel-linked checkout (.vercel/project.json or .vercel/repo.json) pnpm ops setup status and pnpm ops setup env read Vercel's production env names (vercel env ls production once, names only, never values; readVercelProductionNames in scripts/operations/vercel/lib.vercel.mjs, also used by the deploy's env sync). status: a production name missing locally (or pointing at a local URL) but present on Vercel counts as set — cell 設定済み（Vercel）, --json files[].vercel and hosting.vercel read | offline | unread; when the names cannot be read (no CLI, not logged in, offline) one line before the table and the local file only. setup env: production secrets already on Vercel are not generated (the line stays empty); a linked checkout that cannot read the names generates no production secrets and says why. Both take --offline (do not read Vercel). /splice skips production values and resources already on Vercel and stops before the production part when the names are unread
why: status reported Vercel-held production values as missing, so /splice created an extra production bucket and setup env wrote a CRON_SECRET that differed from Vercel's
required_actions: none
verify: `pnpm ops setup status` on a linked checkout shows 設定済み（Vercel） for production names held only on Vercel
manual_steps: -
refs: scripts/operations/setup/README.md, scripts/operations/vercel/README.md, .claude/skills/splice/SKILL.md, council 20261106-115003-fork-init-redesign build b1 order 34 (D51, D52)
notes: status now spends one vercel call (timeout 30 s) on linked checkouts; use --offline to skip it. To generate production secrets locally anyway on a linked checkout: pnpm ops setup env .env.production --offline. Fork-specific impact: not checked.
