# DOWNSTREAM NOTICE id:20261201-134537-eslint-gitignore-optional
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:main | commit:(this commit)
date: 2026-12-01T13:45:37+09:00
severity: info
checkpoint: eslint-gitignore-optional
fixes: 20261128-150325-flux-lint-ignore
pick: clean
hotfix: `pnpm live` builds fail at the pre-build check structure/eslint since flux-lint-ignore (the Vercel CLI upload has no .gitignore for eslint.config.core.mjs to read), so production deploys are blocked
change: eslint.config.core.mjs takes the Git-ignore entry from eslint-rules/git-ignore.mjs `gitIgnoreEntries(<.gitignore>)`, which adds includeIgnoreFile only when .gitignore exists in the tree; `pnpm live` exports HEAD with git archive and uploads it with the Vercel CLI, whose default ignore list leaves .gitignore out, so the build's pre-check structure/eslint threw on the missing file. With .gitignore present (local, CI, Git-connected Vercel builds) the config is unchanged; without it nothing is skipped because the uploaded tree is the commit's content only
why: a fork that took flux-lint-ignore cannot build a `pnpm live` deploy (D384: boardgame-site production stuck on its 2026-11-21 version)
required_actions: none
verify: `pnpm test eslint-rules/git-ignore.test.mjs` passes; the next `pnpm live` build passes its pre-build checks
manual_steps: redeploy production with `pnpm live` after taking this (the fork's agent.deploy policy decides who runs it)
refs: eslint-rules/git-ignore.mjs (+ .test.mjs); eslint.config.core.mjs; scripts/operations/deploy/lib.ts exportCommitTree; .notices/20261128-150325-flux-lint-ignore.md
notes: no rule or file of the fork changes; eslint-rules/git-ignore.mjs is a new upstream file
