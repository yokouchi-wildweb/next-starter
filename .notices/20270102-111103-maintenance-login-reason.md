# DOWNSTREAM NOTICE id:20270102-111103-maintenance-login-reason
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261111-131531-backend-auth.1-s02 | commit:- (this commit)
date: 2027-01-02T11:11:03+09:00
severity: info
checkpoint: maintenance-login-reason
resolves: 20270102-044902-account-status-route-operationtype-read
change: POST /api/auth/password/account-status declares maintenance "pass": during normal maintenance /login shows why a password login was refused (wrong_password / account_not_found) instead of the general failure text | the strict level still answers 503
why: the login itself passes normal maintenance, but the question for its refusal was stopped with 503, so the screen fell back to the general text | nothing to follow up: the merge brings it
required_actions: none
verify: `git grep -n 'maintenance: "pass"' -- src/app/api/auth/password/account-status/route.ts` prints one line
manual_steps: -
refs: order 89; src/app/api/auth/password/account-status/route.ts, src/lib/routeFactory/README.md, src/domains/core/auth/API.md, .claude/rules/items/lib/routeFactory.md (maintenance_pass_only)
notes: only the implementations whose password is checked in the client (e.g. Firebase) ask this route; the local password login answers the reason itself | the maintenance_pass_only rule and the README now allow "pass" for this use beside login / logout, the key is unchanged | password reset (POST /api/auth/password/forgot, /reset) stays stopped in normal maintenance as before
