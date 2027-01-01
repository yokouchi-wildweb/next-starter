# DOWNSTREAM NOTICE id:20270101-202354-signup-guidance-text
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261111-131531-backend-auth.1-s02 | commit:- (this commit)
date: 2027-01-01T20:23:54+09:00
severity: action-required
checkpoint: signup-guidance-text
change: the "already registered" guidance of sign-up (first screen, link landing, registration form, /entry) is text only, its login and forgot-password buttons are gone; the phone change step shows the current number as 090-1234-5678 instead of +81...
why: two text keys and one prop are removed: an override or own code that still names them no longer matches the types
required_actions:
1. find own uses of the removed names: `git grep -nE "registeredLoginLabel|registeredForgotLabel|loginHref" -- src ':!src/domains/core'`; 0 lines = nothing to do
   - authConfig.signup.texts.registeredLoginLabel -> removed, authConfig.signup.texts.registeredForgotLabel -> removed: delete the lines from src/config/domains/auth.config.ts; an own screen that reads them writes its own label
   - prop loginHref of SignupGuidance -> removed: drop it from the call (a loginHref of the fork's own parts is not meant)
verify: `pnpm typecheck`; step 1's grep shows no removed name
manual_steps: -
refs: order 86; src/domains/core/auth/components/SignupGuidance/index.tsx, src/domains/core/auth/config.ts, src/domains/core/auth/API.md, src/domains/core/phoneVerification/components/PhoneVerification/PhoneNumberStep.tsx
notes:
- unchanged: the texts per means (registeredPassword, registeredProviders, registeredNone), the contact link for a person with no means, the login link at the bottom of /signup, props and stored values of the phone screens
- /entry has no login link of its own (the marketing layout has no header): a fork that wants one adds it in its own Screen of /entry
- uses outside src/domains/core of registeredLoginLabel, registeredForgotLabel or SignupGuidance: none in the local origin/main refs of oripa-do, pandora, boardgame-site, 88-base, TriQ, next-vnx (`git -C <fork> grep -lE 'registeredLoginLabel|registeredForgotLabel|SignupGuidance' origin/main -- src ':!src/domains/core'`, not fetched for this)
