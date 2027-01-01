# DOWNSTREAM NOTICE id:20270101-124503-auth-local-default
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261111-131531-backend-auth.1-s02 | commit:- (this commit)
date: 2027-01-01T12:45:03+09:00
severity: action-required
checkpoint: auth-local-default
checkpoint_at: aa68cc9c6
change: [every fork] a withdrawal ends every session of the person for good; next-starter itself and new forks now keep passwords in the app's own DB (auth: local); an existing fork is NOT switched | [forks already on auth: local] logout, return after withdrawal, my page saving and re-registration are fixed
why: type changes, and a switch made too early sends every general user to the password reset
required_actions:
1. [every fork] keep your own value of auth in backend-selection.json when merging (the file is yours, type 5). A fork with real users on Firebase passwords does NOT switch to local before the tools of the second stage are shipped
2. [every fork with own code on it] `git grep -nE "resolveSignupTarget|sessionsInvalidatedAt|PasswordHolder|hasPassword|PreparedSignupAccount|findSoftDeletedUser|assertSelfUpdateAllowed|setAccountPassword" -- src`
   - resolveSignupTarget takes ticketOpenedAt (null when about to open a ticket); DuplicateCheckResult.returning has sessionsInvalidatedAt
   - PasswordHolder.kind has a third value former; PreparedSignupAccount a third kind own; a switch over them needs the case
   - an own admin screen shows its password field by canSetPassword, not hasPassword; setAccountPassword returns the identity
   - findSoftDeletedUser takes role; assertSelfUpdateAllowed -> removed
3. [auth: local only] the mail sender (src/business/business.ts mail.defaultFrom) is on a domain verified at the mail provider: sign-up and reset mails are the app's own. `pnpm ops setup status` says "configured" from the key alone → ask the human
verify: `pnpm typecheck`; `git diff <before> -- backend-selection.json` shows no change of auth. pnpm typecheck passes including upstream _screen/* default screens even where your page.tsx points to _components/; a failure there = your fork's core edit is not backward compatible (CLAUDE.md CORE_FILES fork_core_edit_compat) — fix the core side, do not edit the upstream Screen
manual_steps: [auth: local only] the sender domain at the mail provider | [auth: local with Firebase for other uses] the service account keeps roles/firebaseauth.admin
refs: orders 70-75; src/domains/core/auth/README.md, .claude/rules/items/domains/auth.md, docs/setup
notes:
- [every fork] withdrawal: own, by an admin's soft delete or status change; sessions stay ended after the person signs up again; the Firebase account is not disabled, its refresh tokens are revoked through the outbox; earlier withdrawals have no boundary, no backfill; audit reason status_withdrawn; another device of that person goes to /login; a sign-up ticket opened before answers 400 ticket_invalid
- [auth: local only] fixed, no step: the app's logout also ends the Firebase sign-in left in the browser | a withdrawn person who signs up again by mail gets the same users.id back | a login of the former base no longer counts as a way in, so the last working login cannot be removed (409 soleLogin) | a general user can save name, avatar and profile on the my page | the admin screen finds a deleted general user again, and creating an admin never restores a general user's row
- [auth: local only] a person who only has a Firebase login comes in by the password reset, an admin setting the password, or 『パスワードを設定』 on the my page; until then the login answers wrong_password. Sessions made before a switch stay valid
- [auth: local only] not yet, second stage: a hard delete leaves the person's old Firebase account; a former base that is the fork's own implementation is not recognised; in a GCP project that never had Firebase Auth the job auth.deleteCustomTokenAccount is expected to fail and end quarantined (by reading)
- one own password per user, written only by giveOwnCredential under the users row's lock: an own import never overwrites one
- added: authClientBackendStatus (@/lib/authBackend/client); a new repo starts on auth: local, login needs DATABASE_URL and AUTH_JWT_SECRET only; no schema change
- the rule text of CLAUDE.md STACK and the privacy example line that belong to this change are in the next notice, phone-number-release
