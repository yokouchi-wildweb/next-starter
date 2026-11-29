# DOWNSTREAM NOTICE id:20261129-124756-reinforce-guild-args
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:main | commit:b2c908a97
date: 2026-11-29T12:47:56+09:00
severity: info
checkpoint: reinforce-guild-args
change: /reinforce (.claude/skills/reinforce/SKILL.md STEPS 1) gives one example of passing a launcher that needs a picker its arguments: a guild from a council's commission opens with `-- guild --commission=<id> --models=<spec>` (`--last` = the previous models), so no picker opens in a tab an agent opened
why: a guild opened from a commission stopped at the model picker, which nobody could answer in that tab, and left the build bound to a guild that never started (D498)
required_actions: none
verify: -
manual_steps: -
refs: .claude/skills/reinforce/SKILL.md
notes: The skill still knows no team; this is one example of the argument rule. Fork-specific impact: not checked.
