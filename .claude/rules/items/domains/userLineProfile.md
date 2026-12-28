---
paths:
  - "src/domains/core/userLineProfile/**"
---
# domains/userLineProfile
what: holds only the entity declaration of user_line_profiles (the old LINE link rows), kept in the 02-9 shape so a fork can run the switch auth:switch from the tip (D121) | auth:switch's backfill copies its rows into auth identities and notify grants | the table and the domain go in plan 03 | registered false: no service, no route, no generic API
use: userLineProfile (no paths; keeps the table declaration open, default closed)
change: none → /order <direct parent>
rules:
using:
- no_reader: never read or write user_line_profiles (only auth:switch's backfill reads it, by to_regclass) | a LINE user id = the auth identity subject, read via listNotifyRecipients(userIds, lineConnectionProvider) from @/domains/core/auth/services/server/connectionReads
- connect_flow: connecting LINE = auth's flow /api/auth/connections/line/start (no use; URL from connectionStartUrl("line", …); one connection grants every open use: login, notify) | removing = DELETE /api/me/connections/line (all its uses) | never a route or service of this domain
- no_webhook_here: the LINE webhook is auth's /api/webhook/[provider] (always open) | per-event work = <domain>/plugs/connectionEvents/<name>.ts (provider "line"), never a userLineProfile point
editing:
- declaration_only: add nothing here (no service, column, route or receptacle) | LINE work goes to auth (flow, identities), messaging (notify use, LINE channel) or @/lib/line
- no_profile_image: never store the LINE profile image (no URL, no file)
read: what the domain holds, where LINE linking lives now → Overview
