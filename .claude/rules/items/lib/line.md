---
paths:
  - "src/lib/line/**"
  - "src/config/lib/line.config.ts"
---
# lib/line
what: LINE integration: OAuth linking for signed-in users (the LINE userId is stored in user_line_profiles), the LINE item of connectionProviders (plugs/connectionProviders/line.ts: uses login + notify), Messaging API push / reply / multicast / broadcast, webhook parsing and signature check | entry @/lib/line, domain domains/core/userLineProfile
use: userLineProfile (linking) | the sign-in item: always listed while its channel is configured | its webhook part: received by auth's /api/webhook/[provider] (line) while the Messaging secret + provider id are set
change: counterpart = src/config/lib/line.config.ts (login channel, provider id) | other values = env LINE_LOGIN_*, LINE_PROVIDER_ID, LINE_MESSAGING_*, LIFF_ID
rules:
using:
- link_vs_login: the /api/auth/line/* routes only link LINE to a signed-in user | signing in with LINE goes only through the connectionProviders item line (/api/auth/connections/line/*), never a fork's own sign-in route
- issuer_scoped: a LINE identity's issuer = lineIssuer() = the token iss + "#provider=<LINE provider id>" (LINE subjects differ per provider, D97 D106) | the item and the 02-4 backfill read the same function | no provider id → the item is hidden and the backfill's LINE stage stops
- no_profile_image: never store the LINE profile image (no URL, no file)
- state_helpers: a fork's own LINE OAuth flow (a linking variant; sign-in is the item line) calls issueOAuthState / verifyOAuthState, never copies the nonce / state code | another flow uses another cookieName | the caller deletes the cookie after the check | on failure ignore the redirect target and go to "/"
- retry_key_stable: a resend reuses lineRetryKey(<a value stable across resends, e.g. the delivery id>) within 24 hours
- webhook_handler_items: per-event work goes to an auth connectionEvents item <domain>/plugs/connectionEvents/<name>.ts with provider "line" (the LINE event = ctx.event.payload; pnpm generate extensions) | the receiver route is never edited
editing:
- verify_api: the link flow verifies id_token with LINE's Verify API | the sign-in item verifies it over LINE's JWKS with src/lib/oidcVerify (nonce checked) | never decode a token without verifying it
- signed_webhook: the item's webhook.verify checks x-line-signature (HMAC-SHA256) before anything is recorded or handled
read: setup, link button, unlink, push, webhook, flex → Usage | routes, service, library exports, state helpers → API | security, notes → Internals
