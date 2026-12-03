---
paths:
  - "src/lib/google/**"
  - "src/config/lib/google.config.ts"
---
# lib/google
what: the Google item of connectionProviders (plugs/connectionProviders/google.ts: OIDC Google sign-in, use login only) and its maker createGoogleConnectionProvider | entry @/lib/google
use: always
change: counterpart = src/config/lib/google.config.ts (oauthClientId / oauthClientSecret as env-reading functions)
rules:
using:
- google_via_registry: Google sign-in goes only through the connectionProviders item google (/api/auth/connections/google/*), never Firebase's Google provider or a fork's own route
- google_issuer: identities carry GOOGLE_ISSUER (https://accounts.google.com) whatever iss form the token used | the 02-4 backfill's Google identities read the same constant
- google_no_image: the Google profile picture is never fetched or stored
editing:
- google_no_domains: the lib imports no @/domains and no @/config | values arrive through its config values file
- google_configured: missing client values answer isConfigured() false, never a throw at import or list
read: console setup, routes, settings → Usage | declaration, verify, identity, errors → API | tests → Verification
