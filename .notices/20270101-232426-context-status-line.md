# DOWNSTREAM NOTICE id:20270101-232426-context-status-line
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:main | commit:- (this commit)
date: 2027-01-01T23:24:26+09:00
severity: info
checkpoint: context-status-line
hotfix: the human wants every repo's plain sessions to show their context use now, ahead of the other segments
change: plain Claude Code sessions show "<folder> · ctx <used>%" under the input box: .claude/settings.json gets a statusLine that runs the new scripts/workflow/agent-terminal/statusLine.mjs (reads the session JSON on stdin, records nothing)
why: only the team tools' tabs showed the context use; nothing to follow up, this notice carries the early delivery
required_actions: none
verify: `git grep -n "agent-terminal/statusLine.mjs" -- .claude/settings.json` prints a line and `echo '{}' | node scripts/workflow/agent-terminal/statusLine.mjs` prints "<folder> · ctx -%"
manual_steps: -
refs: .claude/settings.json, scripts/workflow/agent-terminal/statusLine.mjs, scripts/workflow/agent-terminal/README.md 「ステータス行」
notes: the project's statusLine wins over a personal one in ~/.claude/settings.json; to keep your own, put statusLine in .claude/settings.local.json | a tool that passes statusLine with --settings (the team tools) keeps its own line | "-%" until the first reply of a session | forks not checked
