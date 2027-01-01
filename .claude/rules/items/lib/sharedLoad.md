---
paths:
  - "src/lib/sharedLoad/**"
---
# lib/sharedLoad
what: createSharedLoad(load) (@/lib/sharedLoad): one load shared by calls at once and kept after a success, a failure forgotten so the next call loads again; client and server
use: always
change: none → /order <direct parent>
rules:
using:
- shared_not_held: a load done once per page or process (an SDK script, a lazy import) → createSharedLoad, never a module variable that holds the promise (it keeps a failure until a reload)
- shared_scope: the value lives as long as the page or the process → never data of one user or one request (→ lib/requestMemo)
editing:
- shared_pure: no dependencies, no timers, no retry of its own
read: example → Usage | behavior → API
