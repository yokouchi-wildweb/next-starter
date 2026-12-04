# DOWNSTREAM NOTICE id:20261204-155240-ship-checks-light
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:main | commit:fd4cd333e
date: 2026-12-04T15:52:40+09:00
severity: info
checkpoint: ship-checks-light
change: Lighter ship checks on small machines. (1) `pnpm check notices` reads the .notices history once (the same failures). (2) In `pnpm check --phase=ship` the phase runner passes env `PHASE_RANGE` to a check it picked by watch; `pnpm check rules` then checks coverage only on the range's files (all of them when a rule file itself changed) and runs the generated check only when the range touches a generator, a generation declaration or a generated output. (3) `pnpm check lib-package` on a ship range type-checks only the libs the range touches and the libs that read them (libs closure, peers), unless tsconfig / package.json / the lockfile / a lib declaration / the check itself changed. Called by name or with `--all`, every check reads everything as before. (4) /flux: a plain `/flux` now advances one batch up to the next HUMAN GO segment (one approval, one pre-push check, one push; the agent may cut it shorter with a one-line reason); `/flux next` = one segment at a time; widths, `all`, `light`, `to` and `steps:` are unchanged; a failed pre-push check is rerun alone on each carried segment commit, oldest first, to find the segment
why: on a 2-core machine the ship checks and a per-segment pre-push check took minutes each (D505)
required_actions: none (take the segment in; calling tools pass a width to /flux, so they are not affected)
verify: `pnpm check --phase=ship` passes
manual_steps: -
refs: scripts/workflow/notices/noticeFields.mjs, scripts/runner/phases/run.mjs, scripts/runner/phases/README.md, scripts/workflow/rules/lib.ruleRepo.mjs, scripts/structure/lib-package/range.mjs, .claude/skills/flux/SKILL.md
notes: The checks' verdicts are unchanged; only what they read on a ship range is narrowed. Fork-specific impact: not checked.
