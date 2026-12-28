---
paths:
  - "src/domains/core/userXProfile/**"
---
# domains/userXProfile
what: the home of the X API use (use "api" item plugs/connectionUses/api.ts): calling the X API as a user | entry userXProfileService (@/domains/core/userXProfile/services/server/userXProfileService) | no table: X ids, keys and infos live in auth
use: userXProfile (no paths; opens the api use item + the services)
change: none → /order <direct parent>
rules:
using:
- client_entry: X API calls as a user only through userXProfileService.getValidClient(userId) | never build a user client from stored tokens yourself
- x_ids: X ids via findByUserId / findByXUserId (the auth identity subject) | never a table of X accounts in a domain
- connect_flow: connecting = auth's /api/auth/connections/x/start (no use; URL from connectionStartUrl("x", …); grants every open use incl. api) | removing = DELETE /api/me/connections/x (all its uses) | never a route of this domain
editing:
- no_table_service: no table service, generic API or route in this domain | identities, keys and infos stay in auth
- keys_via_read_key: keys only through auth's readKey (read, refresh, save) | never decrypt, store or revoke a key here (auth revokes through the outbox)
read: what it holds → Overview | connect, call the API → Usage | service shapes → API | how keys refresh → Internals
