# DOWNSTREAM NOTICE id:20261229-201806-hotfix-generated-append
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:main | commit:(this commit)
date: 2026-12-29T20:18:06+09:00
severity: info
checkpoint: hotfix-generated-append
resolves: 20261228-211421-hotfix-apply-generated-no-conflict
change: scripts/workflow/notices/hotfixApply.mjs no longer stops on generated files and line lists. A generated file (the fork tree's src/lib/forkOwnership/intake.txt generated / region row, or a domain every-run output) is never 3-way merged or written: the tool prints `regenerate <path> <command>` (e.g. pnpm generate district-map) and the agent runs the command after the pick, committing the result with it (/flux SKILL.md HOTFIX). A line list (intake append row that is not JSON, e.g. src/lib/CATALOG.md) whose 3-way merge conflicts gets only the fix's added lines (`appended`), placed after the fix parent's line before the block or before the one after it when that line occurs once in the fork's file; otherwise `gap append <path>: <line>` (not a stop). Other files keep the earlier rules (lag-only → lagging, hand-edited → conflict); nothing is replaced or removed
why: the Prairie line (next-vnx) could not pick a hotfix ahead: its own lines in src/registry/district-map.jsonl and a neighbour-row drift in src/lib/CATALOG.md stopped the whole hotfix although it added one line to each
required_actions: none
verify: -
manual_steps: -
refs: scripts/workflow/notices/hotfixApply.mjs (intakeKinds, insertAddedLines); .claude/skills/flux/SKILL.md HOTFIX, TAKE-IN TABLE rows 1 and 5; .notices/README.md 緊急修正(hotfix)
notes: hotfixApply runs from the upstream tip (/flux TIP TOOLS, railroad, fleet), so nothing for forks to take in or do. A line inserted into a CATALOG.md may conflict in the next segment's merge; it is resolved by the TAKE-IN TABLE append row (upstream's content first, the fork's additions after). A JSON append file (package.json …) gets no inserted line (adding a key changes the comma of the line before it)
