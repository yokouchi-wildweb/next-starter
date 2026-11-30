---
paths:
  - "src/lib/authBackend/**"
  - "src/**/plugs/auth/**"
  - "src/**/plugs/authClient/**"
---
# lib/authBackend
what: the auth port (key auth): selecting points auth (server) and authClient (client) choosing who holds a general user's own credentials (local | firebase, one key picks both), their operations, getAuthAdapter / getAuthClientAdapter, the always-available local operations, the two statuses, the contracts
- entries: @/lib/authBackend/server, @/lib/authBackend/client (client point), @/lib/authBackend/points (types), @/lib/authBackend/node (contracts)
use: always
change: select = pnpm workflow backend-selection set auth <name> (both points) | add an implementation = <your lib>/plugs/auth/<name>.ts and plugs/authClient/<name>.ts, same name (declaration + adapter), passing authContract and authClientContract
rules:
using:
- own_credentials_only: the port holds email + password, email links, phone confirmation and sign-in with a server-issued token only | external logins (Google, LINE …) and their start go through loginMethods, never a provider's built-in external login
- not_the_domain: identities, credential tables, lock, audit, notices, status branches and sessions stay in the auth domain | this lib only talks to the provider
- bind_store: server operations come only from adapter.bind(store) | the store reads / writes the caller's credential records inside the caller's tx | no per-op deps argument
- bind_app: client operations come only from getAuthClientAdapter().bind(app) | app = the caller domain's services/client sign-in / sign-out of the app session | the lib knows no route
- id_token_null: a client sign-in result with idToken null means the implementation already made the app session (local) | otherwise exchange the token on the server through verifyCredential
- app_result: what the app session sign-in returns as result (R) comes back untouched as AuthClientSignIn.app | null on a provider sign-in | read the caller's facts (e.g. reactivation) from it, never a side channel
- local_always: createLocalAuthOperations is exported whatever is selected (admins sign in with local passwords in a firebase repo too)
- via_adapter: callers use getAuthAdapter() / getAuthClientAdapter(), never a plugs item or the generated extensions file directly | tests swap with setAuthAdapterOverride / setAuthClientAdapterOverride
- facts_errors: the lib throws AuthAccountExistsError / AuthAccountNotFoundError / AuthCredentialRejectedError / AuthOperationUnsupportedError | the caller maps them to DomainError
editing:
- no_domains: the lib imports no @/domains and no @/config (district-no-domains)
- unsupported_throws: an operation or credential kind an item does not provide throws AuthOperationUnsupportedError and is left out of its declaration.provides
- hashing: password hashes only through @/lib/passwordHash
- client_items_light: a client item never loads a browser SDK at import (the startup status reads it through ./server) | isConfigured without the SDK, the SDK by a lazy import inside the operations
- client_entry: ./client never reaches node, firebase-admin or a server module
read: calls, selection, fake, contract → Usage | operations, errors, per-implementation table → API | adding an implementation → Extension | firebase error mapping → Internals
