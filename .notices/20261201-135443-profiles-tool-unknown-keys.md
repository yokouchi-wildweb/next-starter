# DOWNSTREAM NOTICE id:20261201-135443-profiles-tool-unknown-keys
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:main | commit:(this commit)
date: 2026-12-01T13:54:43+09:00
severity: info
checkpoint: profiles-tool-unknown-keys
fixes: 20261129-200755-profile-registration
pick: clean
uses: .notices/20261129-200755-profile-registration.profiles.mjs, .notices/20261129-200755-profile-registration.profiles.test.mjs
resolves: 20261130-105331-profiles-tool-unknown-field-keys
change: the profile-registration tool (.notices/20261129-200755-profile-registration.profiles.mjs) no longer copies a profile.json field key that entity.json fields[] does not hold (outside FIELD_KEYS, e.g. maxLength); its plan prints one line per field with the dropped keys (`fields[<n>] <name>: 消した鍵 …`) and does not stop. No profile generator ever read such a key, so the table and the forms do not change; the table guard is unchanged
why: the copied key made pnpm check domain-tables stop on 「fields[n] の知らない鍵 maxLength」 (oripa-do user: 10 fields)
required_actions:
1. only a fork that ran the profile-registration tool before this fix: `pnpm check domain-tables`; if it stops on 「fields[n] の知らない鍵 <key>」, delete that key from src/domains/core/userProfile/entities/<role>Profile/entity.json (no reader, nothing else changes)
verify: a fork that runs the tool after this sees the dropped keys in its plan and pnpm check domain-tables passes
manual_steps: -
refs: .notices/20261129-200755-profile-registration.profiles.mjs (knownKeysOf, droppedFieldKeysOf); src/lib/domain/definition/declaration.mjs FIELD_KEYS
notes: a fork that has not run the tool yet uses the fixed one; a fork that ran it and removed such keys by hand (oripa-do 5b0e69b2d) has nothing to do; a fork that ran it and pnpm check domain-tables stops on 「fields[n] の知らない鍵 <key>」 deletes that key from src/domains/core/userProfile/entities/<role>Profile/entity.json (no reader, nothing else changes)
