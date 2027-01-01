# DOWNSTREAM NOTICE id:20270101-222217-registered-guidance-fix
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261111-131531-backend-auth.1-s02 | commit:- (this commit)
date: 2027-01-01T22:22:17+09:00
severity: action-required
checkpoint: registered-guidance-fix
change: the "already registered" guidance of sign-up names only providers that have a connection provider item, and the registration form and the link landing show one login button under it
why: 20270101-202354-signup-guidance-text removed the login button of the guidance and did not name these two screens, which have no other login link of their own; an own copy of them does not get the button from the merge
required_actions:
1. find own copies: `git grep -nE "useSignupRegistrationForm|useSignupLinkContinue|SignupGuidance" -- src ':!src/domains/core'`; 0 lines = nothing to do in this notice
2. in each hit that renders the outcome kind "registered" of /signup/register or /auth/continue: put `<LoginLinkButton />` under the guidance (`import { LoginLinkButton } from "@/domains/core/auth/components/common/LoginLinkButton"`, no props) | an own login button or link there already: keep it, add nothing | an own copy of /signup that has a login link at its bottom: add nothing
verify: `pnpm typecheck`; each hit of step 1 on those two routes shows a way to /login when the outcome is registered
manual_steps: -
refs: order 88; src/domains/core/auth/services/server/duplicates/findAccountsByEmail.ts, src/domains/core/auth/components/common/LoginLinkButton.tsx, src/domains/core/auth/components/Registration/index.tsx, src/domains/core/auth/components/SignupContinue/index.tsx, src/domains/core/auth/API.md
notes:
- provider names: an identity whose issuer has no item (local, Firebase, an item that was removed or whose settings are missing) was shown by its issuer URL; it is now left out, and with none left the answer is means none (the text registeredNone with the contact link). The query means / provider of /login?login_error=already_registered follows the same answer
- a fork that stores identities of an own issuer and wants it named: give it an item in its own plugs/connectionProviders/
- the button shows for every means, none included; /signup, /entry and SignupGuidance itself look as before, the button at the bottom of /signup is now the same shared part
- own copies in the local origin/main refs of boardgame-site, 88-base, TriQ, next-vnx, oripa-do, pandora (not fetched): none; only upstream's own two Screens use the containers
