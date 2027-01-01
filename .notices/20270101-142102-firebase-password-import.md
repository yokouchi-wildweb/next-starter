# DOWNSTREAM NOTICE id:20270101-142102-firebase-password-import
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261111-131531-backend-auth.1-s02 | commit:- (this commit)
date: 2027-01-01T14:21:02+09:00
severity: info
checkpoint: firebase-password-import
change: a fork whose people log in with Firebase passwords can now move to the app's own login (auth: local) without asking anyone to reset: two tools and a guide in numbered steps
why: auth-local-default told such forks to wait for these tools
required_actions: none
verify: `pnpm task --list` shows auth:firebase-password-import
manual_steps: -
refs: docs/setup/Firebaseから自前のログインへの移行.md (the guide, start here), docs/journal/2027-01-01--next-starter--firebase-password-import-rehearsal.md, src/domains/core/auth/Internals.md; orders 79, 81, 82
notes:
- a fork that does not use Firebase: nothing to do besides taking this in
- a fork whose people have no Firebase passwords: nothing to do besides taking this in
- a fork with people on Firebase passwords: taking this in moves nobody and changes no login. Keep auth: firebase in backend-selection.json until the day of the guide; when to move is the human's decision, never part of /flux
- tools: `pnpm ops setup firebase-password-keys [--env <stage>]` writes the project's four hash keys into the env file, values never shown | `pnpm task auth:firebase-password-import` = dry run by default (counts only), `-- --apply` writes, `--show-ids` lists users.id of the people not moved, on the terminal only. Firebase is only read
- before the day: mail from the app really arrives (sender's domain); the service account can read the hash settings (firebaseauth.configs.get, firebaseauth.configs.getHashConfig; the tool says when they are missing)
- the run belongs right before the switch, inside strict maintenance; the day has three deploys. Until the site opens again the way back loses nothing
- a dev DB that is the production DB: `--apply` with the development env moves production's people too
- cleaning up old Firebase accounts and identities comes in a later stage
