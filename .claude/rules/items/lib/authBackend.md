---
paths:
  - "src/lib/authBackend/**"
  - "src/**/plugs/auth/**"
---
# lib/authBackend
what: the auth port (key auth): the server selecting point auth choosing who holds a general user's own credentials (local | firebase), its operations, the selected adapter getAuthAdapter, the always-available local operations, authBackendStatus, the contract | entries @/lib/authBackend/server, @/lib/authBackend/points (types), @/lib/authBackend/node (contract)
use: always
change: select = pnpm workflow backend-selection set auth <name> | add an implementation = <your lib>/plugs/auth/<name>.ts (declaration + adapter) passing authContract
rules:
using:
- own_credentials_only: the port holds email + password and email links only | external logins (Google, LINE …) go through loginMethods, never a provider's built-in external login
- not_the_domain: identities, credential tables, lock, audit, notices, status branches and sessions stay in the auth domain | this lib only talks to the provider
- bind_store: operations come only from adapter.bind(store) | the store reads / writes the caller's credential records inside the caller's tx | no per-op deps argument
- local_always: createLocalAuthOperations is exported whatever is selected (admins sign in with local passwords in a firebase repo too)
- via_adapter: callers use getAuthAdapter(), never a plugs item or the generated extensions file directly | tests swap with setAuthAdapterOverride
- facts_errors: the lib throws AuthAccountExistsError / AuthAccountNotFoundError / AuthCredentialRejectedError / AuthOperationUnsupportedError | the caller maps them to DomainError
editing:
- no_domains: the lib imports no @/domains and no @/config (district-no-domains)
- unsupported_throws: an operation or credential kind an item does not provide throws AuthOperationUnsupportedError and is left out of its declaration.provides
- hashing: password hashes only through @/lib/passwordHash
read: calls, selection, fake, contract → Usage | operations, errors, per-implementation table → API | adding an implementation → Extension | firebase error mapping → Internals
