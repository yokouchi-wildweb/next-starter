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
- mask_in_console: before opening the category recording, mask t, token, code and every name added to secretParams in the Clarity project's settings too (required, docs/setup/services/clarity.md)
- no_secret_links: a link whose href holds a secret, and a secret inside another parameter's value, are not masked by the code → never put such a link on a page; add the outer parameter's name to secretParams
editing:
- reads_url: keep readsUrl: true (Clarity reads location and referrer itself)
- drop_secrets: secretParams go into the drop of the config the vendor's script passes to start; stop alone is too late on an in-app move (Clarity sends the new URL first)
- stop_not_consent: revoke uses the stop command, never the consent command (a refused consent goes on recording without cookies)
read: turn it on → Usage | stop, restart, secret URLs → Internals
