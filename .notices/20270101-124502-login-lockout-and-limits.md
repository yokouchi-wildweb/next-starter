# DOWNSTREAM NOTICE id:20270101-124502-login-lockout-and-limits
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261111-131531-backend-auth.1-s02 | commit:- (this commit)
date: 2027-01-01T12:45:02+09:00
severity: action-required
checkpoint: login-lockout-and-limits
checkpoint_at: 99a815bea
change: [every fork] the lock settings moved from userConfig to authConfig and the own login's rate limits have new names and count failures only (admins log in this way everywhere) | [auth: local only] general users are never locked permanently by failed logins, and are told by mail
why: renamed config keys and rate limit rules stop a fork's type check; people the old rule locked stay locked
required_actions:
1. [every fork] `git grep -n "authLockout" -- src/config src/domains src/app`: move an override from src/config/domains/user.config.ts to src/config/domains/auth.config.ts, one set per role category `{ admin, user }`; shortLockDurationSeconds (number) -> shortLockDurationsSeconds (list, the last value repeats); permanentLockThreshold may be null = never. An empty list or a 0 stops at load
2. [every fork] `git grep -nE "loginSubnet|rateLimit: \"login\"|^\s+login:" -- src/config/domains/rateLimit.config.ts src/app`: rules login, loginSubnet -> removed. New: loginFailureIp 20 / 15 min, loginFailureSubnet 100 / 15 min, loginFailureEmail 20 / 1 h, passwordChange 5 / 15 min. Move the values, or declare an own category in Extra
3. [every fork] `git grep -nE "checkLockState|recordFailedLogin|formatShortLockMessage|PERMANENT_LOCK_MESSAGE|FailedLoginOutcome|LockState" -- src`: all removed; the policy is auth's; locking a user after failed logins = userService.lockForSecurity (auth only)
4. [every fork with an own login screen] a refusal is 429 with code login_limited and the text authConfig.login.texts.limited; no Retry-After and no resetAt in the body: show the server's message
5. [auth: local only] find general users the old rule locked (read only) and show the list to the human, who undoes it on the status tab: `pnpm ops db inspect query "SELECT DISTINCT u.id, u.role FROM user_status_histories h JOIN users u ON u.id = h.user_id WHERE u.status = 'security_locked' AND h.trigger = 'security_lockout'"` (admins are meant to be locked by the rule)
verify: `pnpm typecheck`; the greps of 1-3 find no old name
manual_steps: -
refs: orders 68, 69; src/domains/core/auth/README.md, src/config/domains/auth.config.ts
notes:
- admins as before: 5 failures = 30 minutes, 15 = permanent. General users with own passwords: 5 = 1 minute, then 5, 15, 30, 60 minutes; back to 0 with a right password, a reset or 24 hours without a failure
- attempts at the same time are all counted; an attempt during a lock is not checked and not counted
- a fork that loosens authLockout keeps the failures one account can have in 1 hour below loginFailureEmail (upstream: at most 9)
- mail auth.loginLocked: once per series of locks, through the outbox; feature outbox closed = one try, may be lost
- new public parts: clearRateLimit, keyedHash (@/lib/jwt), subnetOf (@/lib/request); lock texts show Japanese time; no schema change
