# DOWNSTREAM NOTICE id:20270102-112856-account-screen-texts
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261111-131531-backend-auth.1-s02 | commit:- (this commit)
date: 2027-01-02T11:28:56+09:00
severity: info
checkpoint: account-screen-texts
change: six default values of authConfig.account.texts change their words: passwordChangeDone, passwordBackLabel, continueDoneLabel, emailChangeHint, emailRegisterHint, emailSentBody | keys, types, screens and behavior are unchanged
why: the words users read on the account screens (email change / register, password set / change) change with the merge | nothing to follow up
required_actions: none
verify: `git grep -n "アカウント設定に戻る" -- src/domains/core/auth/config.ts` prints two lines
manual_steps: -
refs: order 90; src/domains/core/auth/config.ts (account.texts)
notes: a fork's own value of one of these keys in src/config/domains/auth.config.ts keeps winning | on 2027-01-02 none of 88-base, TriQ, boardgame-site, next-vnx, oripa-do, pandora had one (their local origin/main, not fetched)
