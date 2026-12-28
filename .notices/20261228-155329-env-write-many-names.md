# DOWNSTREAM NOTICE id:20261228-155329-env-write-many-names
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261106-115003-fork-init-redesign.1-setup | commit:d85d16b7a
date: 2026-12-28T15:53:29+09:00
severity: info
checkpoint: env-write-many-names
change: pnpm ops vercel env-add <name>... <environment> and pnpm ops setup env-production <name>... take one or more names; one run = one guard = one /allow evp permit, so one service's production keys go in one run. One name: stdin or --value-file holds the value as before. Two or more: it holds NAME=value lines with exactly those names (lacking, empty or extra names are refused before the guard; nothing is called or written). env-add calls vercel env add per name (value on stdin), writes each added production name to .env.production, and stops at the first failure printing the names added (exit 5). Shared reader readValuesInput in scripts/operations/setup/lib.envFile.mjs. The default agent.entries.env_production is now pnpm ops setup env-production <名前>...; /allow, /vercel and /splice follow
why: a service with two production keys needed two permits: the second write was refused after the first used the permit
required_actions: none
verify: `pnpm workflow devcheck danger evp` (with a permit) prints `pnpm ops setup env-production <名前>...`
manual_steps: -
refs: scripts/operations/vercel/README.md, scripts/operations/setup/README.md, scripts/workflow/devcheck/README.md, .claude/skills/splice/SKILL.md, .claude/skills/vercel/SKILL.md, .claude/skills/allow/SKILL.md, council 20261106-115003-fork-init-redesign build b1 order 35 (D53)
notes: a fork that wrote its own agent.entries.env_production keeps it. One-name calls work unchanged. Fork-specific impact: not checked.
