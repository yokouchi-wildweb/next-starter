---
paths:
  - "src/lib/passwordHash/**"
---
# lib/passwordHash
what: scrypt password hashing and constant-time verification (hashPassword, verifyPassword) | entry @/lib/passwordHash/server
- the one password rule (passwordRuleSchema: 8-128 chars, no leading / trailing whitespace) | entry @/lib/passwordHash/rule (client-safe)
use: always
change: none → /order <direct parent>
rules:
using:
- passwords_only: a password → this lib | a reversible secret → lib/crypto | a matched token → lib/crypto secret token
- never_throws_on_verify: verifyPassword answers false for null, empty or malformed stored values
- one_rule: every place that accepts a new password (signup, reset, admin set, admin create forms, user creators' password) checks it with passwordRuleSchema and stores it as given | never trim or restate the rule elsewhere
editing:
- stored_format_contract: `<salt hex 32>:<scrypt key hex 128>` is compatible with stored rows; changing key length, salt length or the separator breaks existing passwords (a new format needs a version and a migration)
- constant_time: comparison stays timingSafeEqual
read: usage → Usage | format → API
