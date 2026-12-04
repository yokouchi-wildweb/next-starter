---
paths:
  - "src/lib/oidcVerify/**"
---
# lib/oidcVerify
what: verify an OIDC ID token against the issuer's remote JWKS (verifyIdToken) or a shared secret the caller passes (verifyIdTokenWithSecret, HS256) — issuer, audience, nonce, expiry, auth_time age — and return the facts (sub, email, emailVerified, authTime, claims) | entry @/lib/oidcVerify/server
use: always
change: none → /order <direct parent>
rules:
using:
- facts_only: the lib returns contents or a reason (OidcTokenRejectedError reason / OidcJwksUnreachableError); what to accept and which status to answer is the caller's (rejected → 401, unreachable → 503 / 502)
- nonce_and_audience: pass the nonce sent in the authorization request and your client id as audience; a login method item never skips them
- email_verified_strict: emailVerified is true only for the boolean true claim
- algorithms: verifyIdToken takes asymmetric algs only | HS256 only through verifyIdTokenWithSecret with a secret the caller holds (a provider that signs with it, e.g. LINE web login) | never alg none, never an HS token on the JWKS entry
editing:
- no_domain: depends on jose only, never on a domain or @/config (D2)
read: usage → Usage | functions, errors → API | how it checks → Internals
