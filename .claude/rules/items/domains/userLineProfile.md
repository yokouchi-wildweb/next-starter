---
paths:
  - "src/domains/core/userLineProfile/**"
---
# domains/userLineProfile
what: links a signed-in user to a LINE account (user_line_profiles) | userLineProfileService (@/domains/core/userLineProfile/services/server/userLineProfileService) | the LINE API, OAuth and messages live in @/lib/line
use: userLineProfile
change: none | LINE webhook events → an auth connectionEvents item (items/domains/auth.md connection_events)
rules:
using:
- no_webhook_here: the LINE webhook is auth's /api/webhook/[provider] (always open) | per-event work = <domain>/plugs/connectionEvents/<name>.ts (provider "line"), never a userLineProfile point
editing:
- no_profile_image: never store the LINE profile image (no URL, no file)
read: what the domain holds → src/domains/core/userLineProfile/README.md Overview
