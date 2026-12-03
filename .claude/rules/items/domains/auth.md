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
  - users.provider_type / provider_uid / local_password / lock columns: still written by today's creators (D29), never read by auth or phoneVerification (only the 02-4 backfill / check)
- identity_reads: a user's account = identitiesOf / identityFor / localCredentialOf / providerAccountOf (services/server/identity) | CredentialAccount = {issuer, subject} | never a providerType switch or NOT_PROVIDER_HELD set
  - lock state of own passwords lives in auth_password_credentials (policy = user lockoutPolicy, fed the credential's counters, outcome mirrored back; admin unlock clears it via the sessionInvalidation item)
- connection_flows: a provider login or an added use = a lib connectionProviders item + config connections only (routes GET /api/auth/connections/[provider]/start, /callback + services/server/connections are auth's) | never a fork route or a popup flow for it (redirect only, D64)
  - login screen entries = listLoginEntries (the live login pairs, order authConfig.loginEntries) rendered by LoginEntries | in an in-app browser, InAppBrowserGuide over the providers whose inAppBrowserUsable is false (lib inAppBrowser)
  - login needs a login grant on the identity (none → no session, no_login_grant) | an added use = that provider auth itself, no re-auth (D112) | the last login means is never removed | keys are revoked only via the outbox (auth.revokeProviderKey)
- identity_work: work when an identity gets or loses a use = that use item's granted / removed (connectionUses, same TX) | provider-side events = a connectionEvents item | no identity milestone point
- new_sign_in: a new user = the one signup flow: identity proof → registration ticket → the form submit (services/server/signup submitSignup, the only caller of createWithIdentity) → bindVerifiedIdentity → establishSession | never create a user at a provider return or a login, never copy status / signing / cookie code
  - withdrawn users: one judgement assertWithdrawnMayReturn (config withdrawn rejoin | refuse) at every entry | rejoin = same users.id through the form, audit user.rejoined
  - form consents beyond terms = a signupConsents item in the record owner's domain (messaging marketingConsent) | terms consent rows = legal recordTermsConsents in the submit TX
- provider_types: USER_PROVIDER_TYPES only | missing kind → /order, never extend the enum
- issuers: callers pass D4 issuer strings (verified iss as is / the item's declared string / "local"), never providerType | the provider_type written by creators lives only in identity/issuerReading.ts (goes with the old columns, 02-10)
- extra_reject: extra refusals → caller, before createWithIdentity (read the state with findByIdentity)
- after_signup: post-registration work → a user_registered milestone, never edit signup/submit.ts
- screen_hooks: rebuilt auth screens call the public hooks, render their form | never import hooks/registration, signup
  - signup screens = useSignupStart (/signup, /entry) → useSignupLinkContinue (/auth/continue, POST on press only) → useSignupRegistrationForm (/signup/register, ticket values) → useSignupComplete (welcome) | no Firebase email link anywhere (D8 D67)
  - account screens = useEmailChange → useEmailChangeLinkContinue (/auth/continue k=email_change) | useSetOwnPassword / useChangeOwnPassword (holder from the credential summary passwordHolder, never a providerType switch)
  - screen wording = config texts: authConfig.signup / login / passwordReset / account / connectionsDisplay texts (account details title, profile and phone rows = userConfig.account.texts) | no string literal in these parts
  - connections screen = useMyConnections (/mypage/connections, add = start-route links, remove = DELETE) | log-in-and-link = /login already_registered → login → /mypage/connections/claim (useClaimTicket, POST on press only) | use names = the use item's label
  - reset screens = useForgotPassword (/forgot-password) → useResetPassword (/password/reset?t=, the POST consumes the link, then the destination) | login failures = useEmailPasswordLogin failure (D82; locked = minutes + reset, never wrong_password, D87) | wording = authConfig.login / passwordReset texts
- ui_session: UI shows the user from useAuthSession only
- token_only: getTokenOnlySession (stale claims) never decides authz (audit actor, demo)
- credential_ops: a credential write to the provider (create account, password, login-name email / phone) = credentialOps (services/server/credentials) in 3 stages: intent → provider outside any TX → the caller's main TX settles the intent | never getAuthOperations().createAccount / updateAccount from a writer
  - user writers use the userProviderAccount item (create / setPassword / setLoginEmail / setLoginPhone, then settle in their own lifecycle TX) | only credentials go to the provider (no display name) | stale intents → cron auth-intent-reconcile
- identity_tables: auth_identities, auth_password_credentials, auth_use_grants, auth_provider_keys, auth_provider_infos, auth_registration_tickets, auth_verification_links (02-4) | expired tickets / links → expiryRules items
  - runtime reads / writes of identities, grants, keys and infos only through services/server/connections/store.ts | tokens and link values stored as hashes, provider tokens only through @/lib/crypto
  - a running DB runs the 02-4 backfill before the 02-5 code (no identity row = not found at login)
- verification_links: a mail link (signup / reset / email_change) = verificationLinks issueLink / consumeLink only (value stored hashed, single use, consumed only by the 『続ける』 POST, never on GET) | no codes, no magic-link login | never a provider's email link
- email_change: changing or registering users.email = account requestEmailChange (link to the new address) → confirmEmailChange on the 『続ける』 POST (userService.update: provider login name first, then users.email, old-address notice auth.emailChanged) | users.email changes only there, never through a provider's email change
- own_password: a user sets or changes their own password only through account setOwnPassword / changeOwnPassword (POST /api/me/password/set|change) | change checks the current password on the server (own hash, or a fresh provider idToken), never a client-only provider password change
- account_connections: the connected-accounts screen reads GET /api/me/connections and removes through DELETE /api/me/connections/[provider]/[use] | names shown only while connectionsDisplay.showNames | a provider identity from the already_registered guidance joins the logged-in user through POST /api/me/connections/claim-ticket
- connection_reads: other domains read connections only through auth's public reads (services/server/connections: listNotifyRecipients, readInfos, useKey), passing their lib's provider item | never a copy of identities, keys or infos, never decrypting keys themselves | useKey refreshes through the provider item's refresh and writes back
- connection_withdraw: on withdrawal the auth userLifecycle item connections removes non-login grants (reason withdrawn), revokes their keys via the outbox and deletes identities left empty (D63 (7)); login grants stay for the rejoin
- registration_ticket: between a verified email / identity and the form submit = registrationTicket (auth_registration_tickets + httpOnly cookie reg_ticket) | no users row before the submit
- email_normalize: every compare and store of an email = normalizeEmail (@/utils/normalizeEmail: trim + NFC + lower, Gmail dots / + kept) | the same-email check = duplicates findAccountsByEmail (guidance by the hit user's means)
- connection_uses: what an external connection is used for = a use item <domain>/plugs/connectionUses/<name>.ts (name = file name) in the domain that owns the concept | a provider × use request is built by one side only (provider uses, or the use's requests) | on / off and asked info = config connections, secrets in env | granted / removed: external effects via enqueueOutbox only
- connection_events: a provider webhook = the provider item's webhook part + auth's receiver /api/webhook/[provider] (always open; never a fork webhook route for a connection provider) | per-event work = an item <domain>/plugs/connectionEvents/<name>.ts {provider, kinds, handle(ctx, tx)} in the domain that owns the concept
  - one event = one TX (withOutbox): external effects via enqueueOutbox only | a throw rolls back and the replay cron retries up to RECEIPT_MAX_ATTEMPTS | handlers also run with identity null (no subject, unknown account)
- no_provider_image: an external login (LINE, X and the rest) never fetches or stores the provider's profile image, URL included
editing:
- db_authority: JWT = identity only, status / role / name from the DB | re-issue signs DB values, never old claims
- session_order: status branch → last login → token → cookie | a refusal writes nothing
- invalidation_boundary: the comparison lives only in session/invalidationBoundary.ts
- hook_contract: hook names, args, returns, form fields = contract, change → notice
- no_consent_default: upstream has no marketing checkbox and no consent default
- referral_param: invite params in mails only while referral is open (route+service)
read: accounts → Overview | flows, provider connections, new sign-in → Usage | endpoints, mails → API | hooks, means → src/domains/core/auth/API.md API | config → Extension | session, guards → src/domains/core/auth/Internals.md Internals
