# DOWNSTREAM NOTICE id:20270102-143749-messaging-endpoints
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261124-170137-backend-delivery.1 | commit:- (this commit)
date: 2027-01-02T14:37:49+09:00
severity: action-required
checkpoint: messaging-endpoints
change: the endpoint ledger (message_endpoints) is made ready for push channels: two new columns, per-kind declarations with subscription keys and transfer, a check of the row right before every send, removal of dead and stale rows, and a watch on the delivery backlog | email, inApp and line send as before
- columns: subscription_keys (jsonb, null) and registered_at (timestamptz, NOT NULL, default now()) | no new table, no new index
- re-registration (POST /api/me/messaging/endpoints by the owner) no longer changes is_active: an endpoint the user turned off stays off (before: it was turned on again)
- MessageChannel.endpoint (type ChannelEndpointShape, exported from @/lib/messaging): { address, keys?, transfer? } or { kinds: { <kind>: that shape } } | keys = zod of the subscription keys, required at registration once declared | transfer: true = another user's registration of the same address takes the row over, only when kind and keys both match | kinds makes `kind` required, an undeclared kind is 400 | a declaration with address only works as before, another user's address stays 409
- the registration input takes an optional `keys` (400 on a channel that declares none) | the DTO is unchanged and never returns keys
- concurrent registrations of one address no longer end in a 500: the row is read again and the rules applied once more, then 409
- channels that read the ledger (no resolveAddresses): right before every send (retries too) the row must still belong to the user, be active, and be registered at or after users.sessions_invalidated_at | addresses that fail are not sent, a delivery with none left becomes suppressed + no_address | after a password change or a ban nothing reaches the user's devices until they register again
- ChannelSendTarget.endpoint { kind, keys } (ledger channels only)
- a send result with addressInvalid: true now deletes the ledger row (before: ignored)
- expiry item messageEndpointsStale (cron expiry-prune, pii): deletes rows not registered again for retention.endpointDays (270) days
- backlog watch at the end of cron messaging-send-sweep: a channel with 10000 or more overdue deliveries, or one 1800 s or more late, writes one serverErrorReport line per run (MessageBacklogExceededError) | config sweep.thresholds { overdue, oldestDelaySeconds }, 0 = off | no new cron or table
why: without the two columns the endpoint list and registration fail (every column is selected) | own code that builds the changed types, calls runSendSweep or relies on re-registration turning an endpoint on needs a fix
required_actions:
1. [user-run] pnpm db:push (adds the two columns; before the new code serves requests)
2. own code that calls runSendSweep: `git grep -n "runSendSweep" -- src ':!src/domains/core/messaging' ':!src/app/api/cron/messaging-send-sweep'` → pass the now required argument report (model: src/app/api/cron/messaging-send-sweep/task.ts)
3. own fakes of the stores and the whole config in tests: `git grep -n -E "MessageSendStore|MessageSweepStore|MessagingConfig\b" -- src ':!src/domains/core/messaging'` → add findLiveEndpoints and removeInvalidEndpoints (MessageSendStore), countOverdue (MessageSweepStore), sweep.thresholds and retention.endpointDays (MessagingConfig) | src/config/domains/messaging.config.ts needs nothing (overrides are partial)
4. own channels that read the ledger: `git grep -L "resolveAddresses" -- 'src/**/plugs/messagingChannels/*.ts'` minus upstream's → for each:
   - the signed-in pages register the device again on load (after a password change it gets nothing until then)
   - addresses that are never registered again (phone numbers): raise retention.endpointDays in src/config/domains/messaging.config.ts, they are deleted after that many days
   - return addressInvalid: true only when the address is certainly dead (the row is deleted)
   - never put target.endpoint.keys in reason, message or a thrown error (they are stored and logged)
   - declare transfer without keys only for addresses nobody else can know (a device token), never for phone numbers
5. own screens that rely on re-registration to turn an endpoint on again: `git grep -n -E "useMessageEndpoints|registerMessageEndpoint" -- src ':!src/domains/core/messaging'` → the user removes the endpoint (DELETE) and registers it again
verify: pnpm typecheck | pnpm test src/domains/core/messaging/services/server | pnpm db:push:check reports zero statements | after the push: pnpm test --db src/domains/core/messaging/services/server/sendMessage/store.db.test.ts
manual_steps: -
refs: council 20261124-170137-backend-delivery orders 01-03; src/domains/core/messaging/services/server/endpoints/README.md, src/domains/core/messaging/services/server/sendMessage/README.md, src/domains/core/messaging/services/server/sweep/README.md, src/lib/messaging/README.md (Extension)
notes: upstream ships no channel that reads the ledger yet, so a fork without one of its own only needs steps 1-3 | the watch runs inside messaging-send-sweep: it is silent when that cron itself stops | forks: not checked
