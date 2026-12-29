# DOWNSTREAM NOTICE id:20261229-175112-hotfix-lag-ledger-flat
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:main | commit:(this commit)
date: 2026-12-29T17:51:12+09:00
severity: info
checkpoint: hotfix-lag-ledger-flat
change: scripts/workflow/notices/hotfixApply.mjs no longer stops on a file the fork never edited (its version equals the merge-base's, it only lags): the file is left unchanged to a later segment, output `lagging <path>`, ledger notes `lagging:`. A file the fork changed by hand still stops as before; nothing is replaced or removed. scripts/workflow/notices/ledger.mjs writes the ledger line for a fork whose repo.json is still the flat form (a warn line; repo_id and tier are read as before); other identity errors still exit 2
why: the Overland line (88-base) stopped on hotfix picks of files it never edited (J1 J2 J3 J6) and could not write the pick's ledger line on its flat repo.json (J5)
required_actions: none
verify: -
manual_steps: -
refs: scripts/workflow/notices/hotfixApply.mjs; scripts/workflow/notices/ledger.mjs; .claude/skills/flux/SKILL.md HOTFIX; .notices/README.md 緊急修正(hotfix)
notes: both tools run from the upstream tip (/flux TIP TOOLS, railroad, fleet), so nothing for forks to take in or do. The fix's lines are not added to a lagging file even when the fix only adds lines (the Overland line asked for it): adding them there makes the next segment's merge conflict on a file the fork never touched (base a b c d, fix parent a b C d, fix a b NEW C d → the fork would hold a b NEW c d and the segment's merge conflicts on c / C); the segment brings the fix
