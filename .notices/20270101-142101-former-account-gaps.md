# DOWNSTREAM NOTICE id:20270101-142101-former-account-gaps
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261111-131531-backend-auth.1-s02 | commit:- (this commit)
date: 2027-01-01T14:21:01+09:00
severity: action-required
checkpoint: former-account-gaps
change: [every fork] own passwords can also be checked against hashes brought from Firebase (four new optional env names, a third value of the password hash method), the point userProviderAccount has two new required members, one warning is renamed | [auth: local only] a hard delete also removes the person's former Firebase account, and the admin screen can create such a person again after a deletion
why: types changed for own code on these parts; nothing changes for a fork without such code
required_actions:
1. [every fork] merge src/config/lib/firebase.config.ts: keep your own values and take the block passwordHashKeys as upstream has it. You already have a key of that name (`git grep -n "passwordHashKeys\|FIREBASE_PASSWORD_HASH_" -- src .env.example`) → drop yours, keep upstream's line. Leave the four env values empty: no error, they are read only for a brought hash
2. [every fork] `pnpm generate extensions` (new outbox job auth.deleteFormerAccount)
3. [every fork with own code on it] `git grep -nE "UserProviderAccountItem|userProviderAccount|findSoftDeletedUser|verifyPassword\(|[pP]asswordHashMethod|FrozenWriteAllowance|custom token account kept" -- src ':!src/domains/core' ':!src/lib/passwordHash' ':!src/lib/authBackend' ':!src/lib/drizzle' ':!src/registry'`; 0 lines = nothing to do but the last item, which has its own search
   - an own item of userProviderAccount: add formerAccountOf(userId, tx?) -> { subject } | null (null when you have no former base) and giveOwnAccount({ userId, passwordHash }, tx) -> void; meaning: src/domains/core/user/types/providerAccount.ts
   - findSoftDeletedUser({ account, role, email }) -> ({ accounts: [...kinds in order], role, email }); it returns { user, account } | null, before the user | null
   - own code that checks a user's stored password with verifyPassword of @/lib/passwordHash/server -> verifyOwnPassword(password, hash) of @/lib/authBackend/server (verifyPassword alone throws FirebaseScryptKeysError on a brought hash)
   - a switch over the password hash method: third value "firebase-scrypt"; over FrozenWriteAllowance: third value "firebase-password-import"
   - a log watch on "custom token account kept (outbox closed)" -> "firebase accounts kept on hard delete" with reason (outbox_closed | firebase_not_configured) and kinds; it no longer holds the user's id
   - own tests that mock the firebase lib: `git grep -n 'module(.@/lib/firebase' -- src`, your own files only (upstream's tests are upstream's); a mock of @/lib/firebase adds firebasePasswordHashKeys; one of @/lib/firebase/server adds firebaseProjectId and readPasswordHashKeys
verify: `pnpm typecheck`; `pnpm check extensions`; `pnpm db:push:check` shows no statement from this change. pnpm typecheck passes including upstream _screen/* default screens even where your page.tsx points to _components/; a failure there = your fork's core edit is not backward compatible (CLAUDE.md CORE_FILES fork_core_edit_compat) — fix the core side, do not edit the upstream Screen
manual_steps: -
refs: orders 78-80; src/domains/core/auth/README.md, Internals.md, src/lib/passwordHash/README.md, src/lib/firebase/README.md
notes:
- a fork that does not use Firebase: nothing to do besides taking this in
- a fork whose people have no Firebase passwords: nothing to do besides taking this in
- no table, column or index changes
- this closes two of the gaps that auth-local-default (20270101-124503) left for the second stage: the former Firebase account after a hard delete, and auth.deleteCustomTokenAccount in a GCP project that never had Firebase Auth (it now ends as done with a warning)
- [auth: local only] auth.deleteFormerAccount works only while the former Firebase keys and project id stay in the config, and needs roles/firebaseauth.admin on the service account; people hard-deleted under auth: local before this keep their old Firebase account. A custom-token job already in quarantine stays there until `pnpm task outbox:reprocess -- --kind auth.deleteCustomTokenAccount`
- [auth: local only] re-creation of a deleted person who only had a Firebase login: same users.id, the new password is the app's own one, for the general and the admin creation; the demo creation still answers 409
