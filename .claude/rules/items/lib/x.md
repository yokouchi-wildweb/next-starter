---
paths:
  - "src/lib/x/**"
---
# lib/x
what: the X (Twitter) API layer over twitter-api-v2: clients (OAuth 1.0a / 2.0 / app-only), tweet and media helpers, error classes, webhook verification | entry @/lib/x (xConnectionProvider = the configured item of connectionProviders, uses login + api) | a user's X keys: auth (key table), used through userXProfile
use: always
change: none → /order <direct parent>
rules:
using:
- x_user_client: acting as a connected user (use api) goes through userXProfileService.getValidClient (auth readKey refreshes and writes back) | keys are stored only by auth's connection flow, encrypted | linking = connectionStartUrl("x") (one connection asks every open X use), removing = DELETE /api/me/connections/x (every use)
- x_login_email: login asks scope users.email and user field confirmed_email = the verified email (null when X gives none; api asks none) | the X app needs Request email from users on (Developer Portal → app → User authentication settings, with Terms of service and Privacy policy URLs)
- x_no_profile_image: the X profile image is never fetched or stored (no login provider's image is kept)
- x_media_oauth1: media upload needs an OAuth 1.0a client | an OAuth 2.0 client cannot upload
- x_webhook_verified: a webhook POST is read through parseXWebhookRequest (signature checked) | GET answers the CRC with handleCrcChallenge
- x_env_secrets: credentials and the encryption key come from env only, never hard-coded
- x_direct_v2: what the helpers lack is called on the client's twitter-api-v2 API directly, not by a new wrapper
editing:
- x_no_rewrap: the lib never re-wraps the whole twitter-api-v2 API | auth and config stay unified here
- x_timing_safe: the webhook signature comparison stays timing-safe (HMAC-SHA256 + timingSafeEqual)
read: setup, posting, connecting, errors, webhook → Usage | functions, service, error codes, routes → API | security, limits → Internals | crypto, twitter-api-v2, pricing → Related
