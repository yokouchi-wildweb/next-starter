# DOWNSTREAM NOTICE id:20270102-191239-mail-sender-status
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261106-115003-fork-init-redesign.1-setup | commit:- (this commit)
date: 2027-01-02T19:12:39+09:00
severity: action-required
checkpoint: mail-sender-status
change: pnpm ops setup status shows the mail row as 未設定 in both columns while the default sender (mail.defaultFrom) is an example.com address, even when the mail service's keys are set or on Vercel; a line "設定: 未設定 …" under the table names the place to fix. In --json a file result may carry "settings" (lines of values to fix in code); its state is then "missing" while "missing" (env names) can be empty. lib mail's entry ./node exports isPlaceholderSender and isDefaultFromPlaceholder. Sending is unchanged, and no build or deploy stops on this.
why: a mail service refuses the example sender, so sign-up and password reset mail never arrive while the table said 設定済み
required_actions:
1. `pnpm ops setup status` → no line 設定: 未設定 under the mail service → nothing to do
2. the line is there → ask the user for the sender address (on the domain verified at the mail service) and set mail.defaultFrom in src/business/business.ts (still source "sample" → `pnpm ops business from-example` first) | not decided yet → leave it: only the table shows it
3. own scripts that read `pnpm ops setup status --json` (`git grep -n "setup status" -- scripts .claude`): a state "missing" with an empty "missing" list now exists; read "settings" there
verify: `pnpm ops setup status` shows the mail row without the line 設定: 未設定 once the sender is set
manual_steps: verify the sender's domain at the mail service (docs/setup/services/resend.md, sendgrid.md) when it is not yet
refs: src/lib/mail/placeholderSender.ts, scripts/operations/setup/lib.status.ts (pendingSettings, withPendingSettings), scripts/operations/setup/README.md, .claude/skills/splice/SKILL.md
notes: read from the local checkouts on 2027-01-02: next-vnx and TriQ have noreply@example.com (their mail row turns 未設定); oripa-do, pandora and boardgame-site have their own domain (no change); 88-base not checked (no sender line in its business.ts).
