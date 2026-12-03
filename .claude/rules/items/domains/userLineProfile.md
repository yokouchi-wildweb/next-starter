---
paths:
  - "src/domains/core/userLineProfile/**"
---
# domains/userLineProfile
what: holds only the entity declaration of user_line_profiles until plan step 02-10 drops the table and the domain (02-9 copies its rows into auth identities and notify grants) | registered false: no service, no route, no generic API
use: userLineProfile (no paths; keeps the table declaration open)
change: none → /order <direct parent>
rules:
using:
- no_reader: never read or write user_line_profiles | a LINE user id = the auth identity subject, read via listNotifyRecipients(userIds, lineConnectionProvider) from @/domains/core/auth/services/server/connections
- connect_flow: connecting LINE (login, notify) = auth's flow /api/auth/connections/line/start?use=<use> | removing = DELETE /api/me/connections/line/<use> | never a route or service of this domain
- no_webhook_here: the LINE webhook is auth's /api/webhook/[provider] (always open) | per-event work = <domain>/plugs/connectionEvents/<name>.ts (provider "line"), never a userLineProfile point
editing:
- declaration_only: add nothing here (no service, column, route or receptacle) | LINE work goes to auth (flow, identities), messaging (notify use, LINE channel) or @/lib/line
- no_profile_image: never store the LINE profile image (no URL, no file)
read: what the domain holds, where LINE linking lives now → Overview
