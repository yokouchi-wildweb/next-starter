# DOWNSTREAM NOTICE id:20261201-134937-tools-recovery-note
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:main | commit:(this commit)
date: 2026-12-01T13:49:37+09:00
severity: info
checkpoint: tools-recovery-note
resolves: 20261130-093610-tools-removal-recovery-note
change: how a fork runs a tool upstream deleted. /flux merges each segment's checkpoint commit and runs that notice's required_actions in the merged tree (.claude/skills/flux/SKILL.md step 5b, step 6), so a uses: tool is in the tree whenever a fork takes segments one by one. A fork that took a segment but did not run its tool there, or took several segments in one merge, extracts the tool from the commit before its deletion and runs it as its notice says, then deletes it — tools-removal: `git show bbd93bed7:.notices/<id>.<name>.mjs > .notices/<id>.<name>.mjs`; domain-migrations-removal: `git show f1ef2465a:src/domains/core/<domain>/scripts/migrations/<name>.ts > <same path>`. Rules: core/notices.md tools: now says the removal's notice names the commit before the deletion (`git show <that commit>:<path>`) (D383); .notices/README.md 本文と添付物の片付け has the same rule; the notes of the two shipped removal notices carry their extraction line
why: the Mesa line (oripa-do F55) took segments whose tools were deleted later without running one of them (shared-read); the removal notices said only that a lagging fork is not affected
required_actions: none
verify: -
manual_steps: -
refs: .claude/rules/core/notices.md tools; .notices/README.md 本文と添付物の片付け; .notices/20261129-182606-tools-removal.md; .notices/20261130-022619-domain-migrations-removal.md; .claude/skills/flux/SKILL.md
notes: no code change; a fork that already ran every tool of the notices it took has nothing to do
