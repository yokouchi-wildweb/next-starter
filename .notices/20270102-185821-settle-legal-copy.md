# DOWNSTREAM NOTICE id:20270102-185821-settle-legal-copy
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261106-115003-fork-init-redesign.1-setup | commit:- (this commit)
date: 2027-01-02T18:58:21+09:00
severity: info
checkpoint: settle-legal-copy
change: pnpm workflow init apply (run by /settle) has a new step "legal": when any of the 3 legal documents in src/config/domains/legal.config.ts is not source "own", it runs pnpm ops legal from-example, and the copy goes into the setup commit. Documents already own are never changed. A file that cannot be read as literals stops the step with the reason. The /settle report and the setup guide tell the human to check the wording and lastUpdatedAt before going public.
why: a new fork met the legal check only at its first production build, and no step told it to make the copies
required_actions: none
verify: `pnpm workflow init status --stage=report` still draws the table
manual_steps: -
refs: scripts/workflow/init/lib.ts (step legal, sampleLegalKinds), scripts/workflow/init/README.md, .claude/skills/settle/SKILL.md, docs/setup/新規プロジェクトの立ち上げ_フォークからデプロイまで.md
notes: an existing fork is touched only when it reruns /settle: a document still on the sample is then copied and committed. Once a document is own, pnpm check legal no longer stops a production build on unread example wording, so a human has to read the copies before the service is public.
