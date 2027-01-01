# DOWNSTREAM NOTICE id:20270101-182101-signup-reset-wording
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261111-131531-backend-auth.1-s02 | commit:- (this commit)
date: 2027-01-01T18:21:01+09:00
severity: action-required
checkpoint: signup-reset-wording
change: the default texts of the sign-up complete screen, the two password reset screens and the reset mail changed, the two reset screens have one title instead of two, and the sign-up form no longer shows the date line of the legal documents; the field behind that line is gone from GET /api/auth/signup/ticket
why: what people see changes after the take-in, and own code that read the removed field fails the type check
required_actions:
1. find own readers of the removed values: `git grep -nE "view\.consents|SignupTicketView|currentConsentVersions" -- src ':!src/domains/core' ':!src/registry'`; 0 lines = nothing to do here
   - an own sign-up form that shows view.consents -> drop the line (recording the consent needs nothing from the form), or read the dates on the server with currentConsentVersions of @/domains/core/legal/services/server
   - title of currentConsentVersions -> getLegalDocument(kind).title of the legal domain's documents entry; the items are { document, version } now
2. an own sign-up complete screen that shows texts.welcomeBody: the default holds "\n" now -> add className="whitespace-pre-line" to its Para, else the break shows as a space. Find it: `git grep -n "welcomeBody" -- src ':!src/domains/core'` (signup/complete/_screen is upstream's)
3. an own Screen for /forgot-password or /password/reset around ForgotPassword / ResetPassword: the parts draw no form title any more, the page title does -> in your Screen `<UserPageTitle>{authConfig.passwordReset.texts.forgotTitle}</UserPageTitle>` (resetTitle on the second). Find it: `git grep -nE "components/(ForgotPassword|ResetPassword)" -- src/app ':!*/_screen/*'`; 0 lines = nothing to do
verify: `pnpm typecheck`; 0 lines of `git grep -n "view\.consents" -- src`. pnpm typecheck passes including upstream _screen/* default screens even where your page.tsx points to _components/; a failure there = your fork's core edit is not backward compatible (CLAUDE.md CORE_FILES fork_core_edit_compat) — fix the core side, do not edit the upstream Screen
manual_steps: -
refs: order 84; src/domains/core/auth/config.ts (signup.texts welcomeTitle, welcomeBody; passwordReset.texts forgotTitle, resetTitle, resetBody), src/domains/core/auth/plugs/messages/passwordReset.ts
notes:
- the consent rows (who, which document, which date, when) are recorded as before; no db:push, no env, no config key added or removed
- own texts stay: keys set in src/config/domains/auth.config.ts, a passwordReset.override.ts and texts saved on the admin screen win over the new defaults. To keep an old default, write it there
