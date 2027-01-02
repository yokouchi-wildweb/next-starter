---
paths:
  - "src/lib/clarity/**"
  - "src/config/lib/clarity.config.ts"
---
# lib/clarity
what: Microsoft Clarity (screen recording), one tracker of @/lib/webTracking (category recording); the entry @/lib/clarity exports only the config type
use: always (records nothing until the id is set and webTracking opens the category recording)
change: counterpart = src/config/lib/clarity.config.ts (projectId)
rules:
using:
- recording_is_personal: it sends the visitor's screen and actions → open the category recording only as a decision of its own, never together with measurement by habit
- mask_in_console: a URL parameter that holds a secret is also masked in the Clarity project's settings (the code cannot clean the URL Clarity reads)
editing:
- reads_url: keep readsUrl: true (Clarity reads location and referrer itself)
- stop_not_consent: revoke uses the stop command, never the consent command (a refused consent goes on recording without cookies)
read: turn it on → Usage | stop, restart, secret URLs → Internals
