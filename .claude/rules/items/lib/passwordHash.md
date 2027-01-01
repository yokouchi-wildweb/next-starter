---
paths:
  - "src/lib/passwordHash/**"
---
# lib/passwordHash
what: Argon2id password hashing and constant-time verification, plus verify-only old scrypt and Firebase (modified scrypt) hashes (hashPassword, verifyPassword, passwordHashMethodOf, needsRehash) | entry @/lib/passwordHash/server
- the one password rule (passwordRuleSchema: 8-128 chars, no leading / trailing whitespace) | entry @/lib/passwordHash (client-safe)
use: always
change: none → /order <direct parent>
rules:
using:
- passwords_only: a password → this lib | a reversible secret → lib/crypto | a matched token → lib/crypto secret token
- never_throws_on_verify: verifyPassword answers false for null, empty, malformed, unknown or over-the-bound stored values | a failure of the computation itself throws (false would count as a wrong password)
- own_password_check: a user's stored hash is verified through verifyOwnPassword (@/lib/authBackend/server), which hands over the Firebase keys | verifyPassword directly = only a hash you made yourself
- firebase_keys: a Firebase hash needs the project's four keys as the argument | missing, broken or another project's keys throw FirebaseScryptKeysError (our mistake, never counted as a wrong password) | its message holds env names only
- firebase_import: a stored value from Firebase's salt + hash = makeFirebaseScryptHash only
- one_rule: every place that accepts a new password (signup, reset, admin set, admin create forms, user creators' password) checks it with passwordRuleSchema and stores it as given | never trim or restate the rule elsewhere
- rewrite_at_login: a stored hash is rewritten (needsRehash) only by auth localLogin, after the whole login is allowed, by compare-and-set | any other verifier only reads
- opaque_hash: callers never parse or compare a stored hash; its method = passwordHashMethodOf
editing:
- stored_format_contract: new = the PHC string `$argon2id$v=19$m=..,t=..,p=..$<salt>$<digest>` (base64, no padding), verified by the values it holds | old = `<salt hex 32>:<scrypt key hex 128>`, verified only, never made
  - Firebase = `$firebase-scrypt$m=..,r=..,k=<key fingerprint>$<salt>$<digest>` (firebaseScrypt.ts), verified only, always rewritten at login | never store or log a key
  - all stay verifiable while stored rows may hold them | a new strength = the CURRENT constants only (within LIMITS), a new form = one more branch of parseHash
- no_env: the lib reads no env and no config, keys come as an argument
- constant_time: comparison stays timingSafeEqual
read: usage → Usage | format → API
