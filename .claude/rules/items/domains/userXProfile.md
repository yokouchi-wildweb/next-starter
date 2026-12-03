---
paths:
  - "src/domains/core/userXProfile/**"
---
# domains/userXProfile
what: the home of the X API use (use "api" item plugs/connectionUses/api.ts): calling the X API as a user | entry userXProfileService (@/domains/core/userXProfile/services/server/userXProfileService) | no table (user_x_profiles is declared only until plan step 02-10)
use: userXProfile (no paths; opens the api use item + the services)
change: none → /order <direct parent>
rules:
using:
- client_entry: X API calls as a user only through userXProfileService.getValidClient(userId) | never build a user client from stored tokens yourself
- no_table_read: never read or write user_x_profiles | X ids via findByUserId / findByXUserId (the auth identity subject)
- connect_flow: connecting = auth's /api/auth/connections/x/start?use=api | removing = DELETE /api/me/connections/x/api | never a route of this domain
editing:
- no_table_service: no table service, generic API or route in this domain | identities, keys and infos stay in auth
- keys_via_use_key: keys only through auth's useKey (read, refresh, save) | never decrypt, store or revoke a key here (auth revokes through the outbox)
read: what it holds → Overview | connect, call the API → Usage | service shapes → API | how keys refresh → Internals
