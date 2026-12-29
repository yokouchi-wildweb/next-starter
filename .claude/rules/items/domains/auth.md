---
paths:
  - "src/domains/core/auth/**"
  - "src/config/domains/auth.config.ts"
  - "src/**/plugs/connectionUses/**"
  - "src/**/plugs/connectionEvents/**"
  - "src/**/plugs/signupConsents/**"
---
# domains/auth
what: sign-in, registration (ticket → form submit), JWT session, user deps of the page / API guards (@/domains/auth/<path>, no barrel) | users, status, roles = user
use: always | signup: the gate rule signup
change: counterpart = src/config/domains/auth.config.ts | screens: _components/ calling the public hooks
rules:
using:
- one_account_per_provider: identity = (issuer, subject) in auth_identities, one external account → one user, never merge by email | admins and users share one users table
  - one email = one account across every users row (users_email_uq) | old users provider / password / lock columns: read only by the switch, its gate and providerAccountForCall
- identity_reads: a user's account = identitiesOf / identityFor / localCredentialOf / providerAccountOf (services/server/identity) | CredentialAccount = {issuer, subject} | never a switch on a stored kind
  - lock state of own passwords lives in auth_password_credentials (policy = user lockoutPolicy; admin unlock via the sessionInvalidation item)
- connection_flows: a provider login or an added use = a lib connectionProviders item + config connections only (start / callback routes + services/server/connections are auth's) | never a fork route or a popup flow for it (redirect only)
  - login screen entries = listLoginEntries (the live login pairs, order authConfig.loginEntries) rendered by LoginEntries | in an in-app browser, InAppBrowserGuide over the providers whose inAppBrowserUsable is false (lib inAppBrowser)
  - one connection per provider: connect / login / signup ask all its open uses in one consent, granting only missing ones; disconnect removes all | start URL = connectionStartUrl only
  - login needs a login grant on the identity (none → no session, no_login_grant) | an added use = that provider auth itself, no re-auth | the last login means is never removed | keys are revoked only via the outbox (auth.revokeProviderKey)
- identity_work: work when an identity gets or loses a use = that use item's granted / removed (connectionUses, same TX) | provider-side events = a connectionEvents item | no identity milestone point
- new_sign_in: a new user = the one signup flow: identity proof → registration ticket → the form submit (services/server/signup submitSignup, the only caller of createWithIdentity) → bindVerifiedIdentity → establishSession | no user at a provider return or a login, never copy status / signing / cookie code
  - withdrawn users return only via signup: assertWithdrawnMayReturn (config withdrawn) | rejoin = same users.id, normal form | their login = 403 account_unavailable (start intent=signup = the signup path)
  - a soft-deleted user's email / identity = 403 email_unavailable, never restored
  - form consents beyond terms = a signupConsents item in the record owner's domain (messaging marketingConsent) | terms consent rows = legal recordTermsConsents in the submit TX
- issuers: callers pass issuer strings (verified iss as is / the item's declared string / "local"), never a short kind name
- extra_reject: extra refusals → caller, before createWithIdentity (read the state with findByIdentity)
- after_signup: post-registration work → a user_registered milestone, never edit signup/submit.ts
- screen_hooks: rebuilt auth screens call the public hooks, render their form | never import hooks/registration, signup
  - signup screens = useSignupStart (/signup, /entry) → useSignupLinkContinue (/auth/continue, POST on press only) → useSignupRegistrationForm (/signup/register, ticket values) → useSignupComplete (welcome)
  - account screens = useEmailChange → useEmailChangeLinkContinue (/auth/continue k=email_change) | useSetOwnPassword / useChangeOwnPassword
  - screen wording = config texts: authConfig.signup / login / passwordReset / account / connectionsDisplay texts | no string literal in these parts
  - connections screen = useMyConnections (/mypage/connections, one row per open provider, connectHref / disconnect) | log-in-and-link = /login already_registered → login → /mypage/connections/claim (useClaimTicket, POST on press only) | use names = the use item's label
  - reset screens = useForgotPassword (/forgot-password) → useResetPassword (/password/reset?t=, POST consumes the link) | login failures = useEmailPasswordLogin failure (locked = minutes + reset, never wrong_password) | wording = authConfig.login / passwordReset texts
- ui_session: UI shows the user from useAuthSession only
- token_only: getTokenOnlySession (stale claims) never decides authz (audit actor, demo)
- credential_ops: a credential write to the provider (create account, password, login-name email / phone) = credentialOps (services/server/credentials): intent → provider outside any TX → the caller's TX settles it (local: the TX writes identity + credential) | never getAuthOperations().createAccount / updateAccount from a writer
  - user writers use the userProviderAccount item (create / setPassword / setLoginEmail / setLoginPhone, then settle in their own lifecycle TX) | only credentials go to the provider (no display name) | stale intents → cron auth-intent-reconcile
- identity_tables: auth_identities, auth_password_credentials, auth_use_grants, auth_provider_keys, auth_provider_infos, auth_registration_tickets, auth_verification_links | expired tickets / links → expiryRules items
  - runtime reads / writes of identities, grants, keys and infos only through services/server/connections/store.ts | tokens and link values stored as hashes, provider tokens only through @/lib/crypto
- switch_command: cutover = `pnpm task auth:switch -- --backup-to=<path>`, --dry-run first | RESTRICT FKs to pending rows stop it | till done, assertSwitchDone 503s writes → Internals.md
- verification_links: a mail link (signup / reset / email_change) = verificationLinks issueLink / consumeLink only (value stored hashed, single use, consumed only by the 『続ける』 POST, never on GET) | no codes, no magic-link login | never a provider's email link
- email_change: users.email changes only via account requestEmailChange (link to the new address) → confirmEmailChange on the 『続ける』 POST (userService.update: provider login name first, then users.email, auth.emailChanged to the old address) | never a provider's email change
- own_password: a user sets or changes their own password only through account setOwnPassword / changeOwnPassword (POST /api/me/password/set|change) | change checks the current password on the server (own hash, or a fresh provider idToken), never a client-only provider password change
- email_password: config userEmailPassword = general users (category not admin) may use email + password (login, email signup, reset, own password); off → server refuses | admins always | own password: local auth = all, firebase = admins | judge: emailPassword.ts
- account_connections: GET /api/me/connections lists open providers, DELETE /api/me/connections/[provider] removes every use | names only while connectionsDisplay.showNames | an already_registered identity joins the logged-in user via POST /api/me/connections/claim-ticket
- connection_reads: other domains read connections only via services/server/connectionReads (listNotifyRecipients, readInfos, readKey; never the connections index) with their lib's provider item | never copy identities, keys or infos, never decrypt keys | readKey refresh → API
- connection_withdraw: on withdrawal the auth userLifecycle item connections removes non-login grants (reason withdrawn), revokes their keys via the outbox and deletes identities left empty; login grants stay for the rejoin
- registration_ticket: between a verified email / identity and the form submit = registrationTicket (auth_registration_tickets + httpOnly cookie reg_ticket) | no users row before the submit
- email_normalize: every compare and store of an email = normalizeEmail (@/utils/normalizeEmail: trim + NFC + lower, Gmail dots / + kept) | the same-email check = duplicates findAccountsByEmail (guidance by the hit user's means)
- connection_uses: an external connection's use = an item <domain>/plugs/connectionUses/<name>.ts (name = file name) in the concept's owner domain | a provider × use request is built by one side only | on / off and asked info = config connections, secrets in env | granted / removed: external effects via enqueueOutbox only
- connection_events: a provider webhook = the provider item's webhook part + auth's receiver /api/webhook/[provider] (always open, no fork route) | per-event work = an item <domain>/plugs/connectionEvents/<name>.ts {provider, kinds, handle(ctx, tx)} in the concept's owner domain
  - one event = one TX: external effects via enqueueOutbox only | a throw rolls back and the replay cron retries up to RECEIPT_MAX_ATTEMPTS | handlers also run with identity null (no subject, unknown account)
- no_provider_image: an external login never fetches or stores the provider's profile image or its URL
editing:
- db_authority: JWT = identity only, status / role / name from the DB | re-issue signs DB values, never old claims
- session_order: status branch → last login → token → cookie | a refusal writes nothing
- invalidation_boundary: the comparison lives only in session/invalidationBoundary.ts
- hook_contract: hook names, args, returns, form fields = contract, change → notice
- no_consent_default: marketing consent = one unchecked checkbox apart from the terms, shown while messagingPromotionEmail is open (signupConsents item marketingConsent)
- referral_param: invite params in mails only while referral is open (route+service)
read: accounts → Overview | flows, provider connections, new sign-in → Usage | endpoints, mails → API | hooks, means → src/domains/core/auth/API.md API | config → Extension | session, guards → src/domains/core/auth/Internals.md Internals
