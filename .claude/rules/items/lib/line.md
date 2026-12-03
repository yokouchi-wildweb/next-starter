---
paths:
  - "src/lib/line/**"
  - "src/config/lib/line.config.ts"
---
# lib/line
what: LINE integration: the LINE item of connectionProviders (plugs/connectionProviders/line.ts, entry lineConnectionProvider: uses login + notify), Messaging API push / reply / multicast / broadcast, webhook parsing and signature check | entry @/lib/line | the LINE userId lives only in auth's identity rows
use: always | the item: listed while its channel is configured | its webhook part: received by auth's /api/webhook/[provider] (line) while the Messaging secret + provider id are set
change: counterpart = src/config/lib/line.config.ts (login channel, provider id) | other values = env LINE_LOGIN_*, LINE_PROVIDER_ID, LINE_MESSAGING_*, LIFF_ID
rules:
using:
- one_flow: signing in (use login) and connecting for notifications (use notify) go only through the item line and auth's /api/auth/connections/line/* | never a fork's own LINE sign-in or link route
- push_recipients: a LINE push to a user goes to auth listNotifyRecipients(userIds, lineConnectionProvider) subjects (live notify grants) | skip providerState.friend === false | never store LINE user ids elsewhere
- issuer_scoped: a LINE identity's issuer = lineIssuer() = the token iss + "#provider=<LINE provider id>" (LINE subjects differ per provider, D97 D106) | the item and the 02-4 backfill read the same function | no provider id → the item is hidden and the backfill's LINE stage stops
- no_profile_image: never store the LINE profile image (no URL, no file)
- state_helpers: a LINE OAuth flow outside the item (no upstream route uses one) calls issueOAuthState / verifyOAuthState, never copies the nonce / state code | another flow uses another cookieName | the caller deletes the cookie after the check | on failure ignore the redirect target and go to "/"
- retry_key_stable: a resend reuses lineRetryKey(<a value stable across resends, e.g. the delivery id>) within 24 hours
- webhook_handler_items: per-event work goes to an auth connectionEvents item <domain>/plugs/connectionEvents/<name>.ts with provider "line" (the LINE event = ctx.event.payload; pnpm generate extensions) | the receiver route is never edited
editing:
- verify_jwks: the item verifies id_token over LINE's JWKS with src/lib/oidcVerify (nonce checked) | never decode a token without verifying it
- friend_on_notify: for use notify the item reads the friendship status with the exchanged token and returns received line:friend (LINE_FRIEND_RECEIVED_KEY), omitted when unreadable | the connect never fails on it
- signed_webhook: the item's webhook.verify checks x-line-signature (HMAC-SHA256) before anything is recorded or handled
read: setup, connect / remove notify, push, webhook, flex → Usage | routes, public reads, library exports, state helpers → API | security, notes → Internals
