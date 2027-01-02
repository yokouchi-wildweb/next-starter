---
paths:
  - "src/lib/firebase/**"
  - "src/config/lib/firebase.config.ts"
---
# lib/firebase
what: Firebase SDK setup, a closed lib with 3 entries: @/lib/firebase (errors: FirebaseNotConfiguredError extends BackendNotConfiguredError of @/lib/errors, port "firebase"; normalizeJsonString, config types) | @/lib/firebase/client (app, auth, fstore)
- @/lib/firebase/server (Admin SDK getServerApp / Auth / Firestore / Storage, authAdmin deleteAuthUser / firebaseProjectId)
use: always (boots unconfigured: NEXT_PUBLIC_FIREBASE_* and MY_SERVICE_ACCOUNT_KEY may be empty)
change: counterpart = src/config/lib/firebase.config.ts (public values as literal process.env.NEXT_PUBLIC_FIREBASE_*, serviceAccountKey and the four passwordHashKeys as functions; upstream reads the same env names as before) | other behavior → /order <direct parent>
rules:
using:
- authorize_first: Admin SDK helpers skip the security rules → authorize before calling them
- files_via_storage: files go through @/lib/storage | business code never touches buckets with getServerStorage
- mounted_guard: a new always-mounted Firebase consumer (root layout) skips with isFirebaseClientConfigured (CLAUDE.md BACKENDS unconfigured)
- no_firebase_analytics: never use Firebase Analytics, even when the console offers to turn it on (the same GA4 id would be counted twice) → @/lib/webTracking
editing:
- no_env_in_lib: lib code reads no env | values come only from the config (@lib-config/firebase)
- server_key_server_only: serviceAccountKey() is called only inside ./server, at use time, never at import
  - passwordHashKeys (keys for password hashes brought over from Firebase) are read only through firebasePasswordHashKeys() (@/lib/firebase), called only by server code (lib authBackend verifyOwnPassword)
- unconfigured_only: detect "not configured" only | configured but failing → the real error, never hidden
- lazy_firestore: the Firestore crud resolves Firestore at the first call, never at construction
read: parts and entries → Overview | the config values file → Usage | server helpers → API | unconfigured mode → Internals
