---
paths:
  - "src/lib/authBackend/**"
  - "src/**/plugs/connectionProviders/**"
---
# lib/authBackend
what: the login building blocks without a DB: the receptacle connectionProviders, the check of an own password (verifyOwnPassword), the identity vocabulary (issuers, methods, VerifiedCredential) | passwords are own only: no port chooses who holds them
- connectionProviders: the provider-item receptacle (D106, loginMethods rebuilt; list + knot connectionProviderRegistry in the generated src/wiring/authBackend.ts) | upstream items line, x, google
- entries: @/lib/authBackend/server, @/lib/authBackend/points (types), @/lib/authBackend (wireConnectionProviders, read only by the generated wiring)
use: always
change: add a provider = an item <your lib>/plugs/connectionProviders/<name>.ts (export const provider)
rules:
using:
- own_passwords_only: a general user's password lives in the auth domain's tables only | no phone number here (confirmation = lib phoneVerificationBackend) | external providers (LINE, X, Google …) for login and connected uses go through connectionProviders, never a provider's built-in password or external login
- not_the_domain: identities, credential tables, lock, audit, notices, status branches and sessions stay in the auth domain | this lib only talks to the provider
- providers_via_registry: provider items are read only through connectionProviderRegistry from @/wiring/authBackend, by routes and wiring callers, which pass it to the auth domain | domains never read wiring
- account_base: own account or an account of the former Firebase base = accountBaseOf(issuer) (no env, no SDK) | never compare an issuer prefix on the server
- facts_errors: an item throws AuthCredentialRejectedError for a refused credential | the caller maps it to DomainError
editing:
- no_domains: the lib imports no @/domains and no @/config (district-no-domains)
- providers_in_libs: a connectionProviders item lives only in a lib's plugs, holds no DB access and returns the verified identity, received info and keys only | binding, grants, key storage (encrypted), user creation and sessions stay in the auth domain | issuer = the id token's iss (or the item's declared stable string for oauth2), unique across items
- providers_proof: an item with proof null never lists the use login (the knot throws at load) | oidc = id token through @/lib/oidcVerify, oauth2 = server code exchange + PKCE + state + user API
- providers_configured: an item whose keys or secrets are missing answers isConfigured() false (the registry hides it: 404, no button) | it never throws at import or list
- providers_webhook: a provider's webhook part only verifies the signature and decodes events (issuer, subject | null, eventId, kind, occurredAt, payload) | its own webhook.isConfigured, apart from login | recording, dispatch and replay stay in auth (/api/webhook/[provider], point connectionEvents)
- hashing: password hashes only through @/lib/passwordHash | a check of a stored own password = verifyOwnPassword (local/), the one place that hands it the Firebase keys
read: calls, provider items → Usage | functions, errors, connectionProviders item shape → API | adding a provider → Extension
