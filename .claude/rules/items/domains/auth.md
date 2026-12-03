---
paths:
  - "src/domains/core/auth/**"
  - "src/config/domains/auth.config.ts"
  - "src/**/plugs/externalIdOwners/**"
  - "src/**/plugs/identityLifecycle/**"
  - "src/**/plugs/connectionUses/**"
---
# domains/auth
what: sign-in, registration (pre → full), JWT session, user deps of the page / API guards (@/domains/auth/<path>, no barrel) | users, status, roles = user
use: always | signup: the gate rule signup
change: counterpart = src/config/domains/auth.config.ts | screens: _components/ calling the public hooks
rules:
using:
- one_account_per_provider: identity = (provider_type, provider_uid), never merge by email | admins and users share one users table
- login_methods: an OAuth code-flow login = a lib loginMethods item only (routes GET /api/auth/methods/[name]/start, /callback + flow completeLoginMethod are auth's) | never a fork route for it
- identity_lifecycle: work on an identity being linked / unlinked = an item <domain>/plugs/identityLifecycle/<name>.ts (tx stage same TX, afterCommit) | linked fires in createWithIdentity's identity branch only until K3
- new_sign_in: verify identity → createWithIdentity({ identity: { issuer, subject } }) → bindVerifiedIdentity → establishSession (identity entry: services/server/identity), never copy their status / signing / cookie code | audit = their user.registered / user.rejoined
- provider_types: USER_PROVIDER_TYPES only | missing kind → /order, never extend the enum
- issuers: callers pass D4 issuer strings (verified iss as is / "local"), never providerType | the issuer → provider_type reading lives only in identity/issuerReading.ts (goes at K3) | unknown issuer → /order
- external_id_owner: who already holds an external id (issuer + subject) = an item <domain>/plugs/externalIdOwners/<name>.ts answering users.id | null | auth never reads another domain's link table itself
- extra_reject: extra refusals → caller, before createWithIdentity (read the state with findByIdentity)
- after_signup: post-registration work → a user_registered milestone, never edit registration.ts
- screen_hooks: rebuilt auth screens call the public hooks, render their form | never import hooks/registration, signup, oauth/transition
- ui_session: UI shows the user from useAuthSession only
- token_only: getTokenOnlySession (stale claims) never decides authz (audit actor, demo)
- credential_ops: a credential write to the provider (create account, password, login-name email / phone) = credentialOps (services/server/credentials) in 3 stages: intent → provider outside any TX → the caller's main TX settles the intent | never getAuthOperations().createAccount / updateAccount from a writer
  - user writers use the userProviderAccount item (create / setPassword / setLoginEmail / setLoginPhone, then settle in their own lifecycle TX) | only credentials go to the provider (no display name) | stale intents → cron auth-intent-reconcile
- identity_tables: auth_identities, auth_password_credentials, auth_use_grants, auth_provider_keys, auth_provider_infos, auth_registration_tickets, auth_verification_links (02-4, no reader / writer before 02-5) | tokens and link values stored as hashes, provider tokens only through @/lib/crypto | expired tickets / links → expiryRules items
- connection_uses: what an external connection is used for = a use item <domain>/plugs/connectionUses/<name>.ts (name = file name) in the domain that owns the concept | a provider × use request is built by one side only (provider uses, or the use's requests) | on / off and asked info = config connections, secrets in env | granted / removed: external effects via enqueueOutbox only
- no_provider_image: an external login (LINE, X and the rest) never fetches or stores the provider's profile image, URL included
editing:
- db_authority: JWT = identity only, status / role / name from the DB | re-issue signs DB values, never old claims
- session_order: status branch → last login → token → cookie | a refusal writes nothing
- invalidation_boundary: the comparison lives only in session/invalidationBoundary.ts
- hook_contract: hook names, args, returns, form fields = contract, change → notice
- no_consent_default: upstream has no marketing checkbox and no consent default
- referral_param: invite params in mails only while referral is open (route+service)
read: accounts → Overview | flows, new sign-in → Usage | endpoints, mails → API | hooks, means → src/domains/core/auth/API.md API | config → Extension | session, guards → Internals
