---
paths:
  - "src/lib/authBackend/**"
  - "src/**/plugs/auth/**"
  - "src/**/plugs/authClient/**"
  - "src/**/plugs/connectionProviders/**"
---
# lib/authBackend
what: the auth port (key auth): selecting points auth (server) and authClient (client) choosing who holds a general user's own credentials (local | firebase, one key picks both), their operations, getAuthAdapter / getAuthClientAdapter, the always-available local operations, the two statuses, the contracts
- connectionProviders: the provider-item receptacle (D106, loginMethods rebuilt; list + knot connectionProviderRegistry in the generated src/wiring/authBackend.ts) | upstream items line, x, google
- entries: @/lib/authBackend/server, @/lib/authBackend/client (client point), @/lib/authBackend/points (types), @/lib/authBackend/node (contracts), @/lib/authBackend (wireConnectionProviders, read only by the generated wiring)
use: always
change: select = pnpm workflow backend-selection set auth <name> (both points) | add an implementation = <your lib>/plugs/auth/<name>.ts and plugs/authClient/<name>.ts, same name (declaration + adapter), passing authContract and authClientContract | add a provider = add an item <your lib>/plugs/connectionProviders/<name>.ts (export const provider)
rules:
using:
- own_credentials_only: the port holds email + password and sign-in with a server-issued token only | no phone number: neither written, linked nor returned (confirmation = lib phoneVerificationBackend) | external providers (LINE, X, Google …) for login and connected uses go through connectionProviders, never a provider's built-in external login
- not_the_domain: identities, credential tables, lock, audit, notices, status branches and sessions stay in the auth domain | this lib only talks to the provider
- bind_store: server operations come only from adapter.bind(store) | the store reads / writes the caller's credential records inside the caller's tx | no per-op deps argument
- bind_app: client operations come only from getAuthClientAdapter().bind(app) | app = the caller domain's services/client sign-in / sign-out of the app session | the lib knows no route
- id_token_null: a client sign-in result with idToken null means the implementation already made the app session (local) | otherwise exchange the token on the server through verifyCredential
- app_result: what the app session sign-in returns as result (R) comes back untouched as AuthClientSignIn.app | null on a provider sign-in | read the caller's facts (e.g. reactivation) from it, never a side channel
- local_always: createLocalAuthOperations is exported whatever is selected (admins sign in with local passwords in a firebase repo too)
- via_adapter: callers use getAuthAdapter() / getAuthClientAdapter(), never a plugs item or the generated extensions file directly | tests swap with setAuthAdapterOverride / setAuthClientAdapterOverride
- providers_via_registry: provider items are read only through connectionProviderRegistry from @/wiring/authBackend, by routes and wiring callers, which pass it to the auth domain | domains never read wiring
- providers_independent: connectionProviders is not a selecting point | its items are listed whatever auth implementation is selected
- has_password: whether an account can log in with email + password = AuthAccount.hasPassword (getAccount / findAccountByEmail)
- account_base: which implementation an issuer belongs to, selected or not = accountBaseOf(issuer) (no env, no SDK) | never compare an issuer prefix on the server | a fork's own implementation = null
- facts_errors: the lib throws AuthAccountExistsError / AuthAccountNotFoundError / AuthCredentialRejectedError / AuthOperationUnsupportedError | the caller maps them to DomainError
editing:
- no_domains: the lib imports no @/domains and no @/config (district-no-domains)
- unsupported_throws: an operation or credential kind an item does not provide throws AuthOperationUnsupportedError and is left out of its declaration.provides
- providers_in_libs: a connectionProviders item lives only in a lib's plugs, holds no DB access and returns the verified identity, received info and keys only | binding, grants, key storage (encrypted), user creation and sessions stay in the auth domain | issuer = the id token's iss (or the item's declared stable string for oauth2), unique across items
- providers_proof: an item with proof null never lists the use login (the knot throws at load) | oidc = id token through @/lib/oidcVerify, oauth2 = server code exchange + PKCE + state + user API
- providers_configured: an item whose keys or secrets are missing answers isConfigured() false (the registry hides it: 404, no button) | it never throws at import or list
- providers_webhook: a provider's webhook part only verifies the signature and decodes events (issuer, subject | null, eventId, kind, occurredAt, payload) | its own webhook.isConfigured, apart from login | recording, dispatch and replay stay in auth (/api/webhook/[provider], point connectionEvents)
- hashing: password hashes only through @/lib/passwordHash | a check of a stored own password = verifyOwnPassword (local/), the one place that hands it the Firebase keys
- client_items_light: a client item never loads a browser SDK at import (the startup status reads it through ./server) | isConfigured without the SDK, the SDK by a lazy import inside the operations
- client_entry: ./client never reaches node, firebase-admin or a server module
read: calls, selection, provider items, fake, contract → Usage | operations, errors, per-implementation table → API | adding an implementation or a provider → Extension | connectionProviders item shape → API | firebase error mapping → Internals
