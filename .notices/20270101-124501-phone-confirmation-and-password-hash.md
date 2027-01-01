# DOWNSTREAM NOTICE id:20270101-124501-phone-confirmation-and-password-hash
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261111-131531-backend-auth.1-s02 | commit:- (this commit)
date: 2027-01-01T12:45:01+09:00
severity: action-required
checkpoint: phone-confirmation-and-password-hash
checkpoint_at: 1ff432fa6
change: [every fork] confirming a phone number is its own port, apart from where passwords live, with send limits and Twilio as a second implementation; the number is no longer copied to the login account | [forks where anyone, admins included, logs in with an own password] own passwords are stored as Argon2id
why: one new table, one new selection key, Node 24.7, changed APIs and types, and numbers already copied to Firebase accounts
required_actions:
1. [every fork] runtime: Node 24.7 or newer on the deploy and on every machine that runs the app or its scripts (`node -v`; engines "24" also admits 24.0-24.6, where own logins fail)
2. [every fork] `pnpm workflow backend-selection fill` (new key phoneVerification, upstream firebase), then `pnpm generate extensions`, `pnpm generate registry`, `pnpm generate district-map`
3. [user-run] [feature phoneVerification open, whatever the implementation] `pnpm db:push` BEFORE the deploy: 1 CREATE TABLE phone_verification_codes, 1 foreign key to users (cascade), 1 index, nothing else. Without it the daily expiry-prune run fails at this table. Feature closed = nothing to push
4. [every fork with own code on it] find and align: `git grep -nE "checkPhoneAvailability|verifyPhoneOtp|PhoneCheckSchema|PhoneCheckInput|phone-verification/check|getFirebasePhoneAuthErrorMessage|linkPhoneNumber|PhoneLinkInput|PhoneLinkChallenge|setLoginPhone|HashPasswordOptions" -- src`
   - checkPhoneAvailability -> startPhoneVerification; verifyPhoneOtp -> verifyPhone; PhoneCheckSchema / PhoneCheckInput -> PhoneVerificationStartSchema / PhoneVerificationStartInput
   - POST /api/phone-verification/check -> /start {phoneNumber}; /verify takes {phoneNumber, proof} (before: idToken) and returns the number and the time it was confirmed
   - getFirebasePhoneAuthErrorMessage -> removed; texts are in the domain's constants/texts.ts, chosen by neutral reasons (new one: exhausted)
   - linkPhoneNumber, PhoneLinkInput, PhoneLinkChallenge, setLoginPhone -> removed; an own auth implementation or fake drops phoneNumber from AuthAccount, VerifiedCredential, LocalCredentialRecord, UpdateAccountInput, AuthClientSession and bindVerifiedIdentity; AuthAccountExistsError's field is always "email"
   - the salt option of hashPassword and HashPasswordOptions -> removed; own code that writes a hash calls hashPassword of @/lib/passwordHash/server (an unknown form is refused); mocks of that module add needsRehash, hashPassword, replacePasswordHash
   - an own implementation of the port phoneVerification: `{ isConfigured, bind: () => ({ start, confirm }) }`, the neutral PhoneVerificationFailedError reasons, the challenge kept after a network failure
   - a copied usePhoneVerification: clear the running challenge only after the server accepted the new request
5. [users with foreign numbers] src/config/domains/phoneVerification.config.ts: `export default { allowedCallingCodes: ["81", "886"] } satisfies PhoneVerificationOverride;` (replaced as a whole, keep "81"); interval and limits in the same file
6. after the deploy, once per stage: `pnpm task auth:phone-provider-unlink -- --dry-run` (counts only), show the counts to the human, on their yes `-- --apply`. failed > 0 = run it again; done = wouldUnlink 0. A large notOurs can be another stage on the same Firebase project. A project that never used Firebase skips this (the task ends as failed there)
verify: `pnpm typecheck`; the grep of 4 finds nothing of the old names; `pnpm db:push:check` = zero statements (feature open). pnpm typecheck passes including upstream _screen/* default screens even where your page.tsx points to _components/; a failure there = your fork's core edit is not backward compatible (CLAUDE.md CORE_FILES fork_core_edit_compat) — fix the core side, do not edit the upstream Screen
manual_steps: implementation firebase: the SMS region policy (Firebase > Authentication > Settings) set to the same countries as allowedCallingCodes | after the deploy: one own login of an existing user and one sign-up by hand | Twilio only when chosen: docs/setup/services/twilio.md
refs: orders 59-66; docs/setup (SMS), src/lib/phoneVerificationBackend/README.md, src/lib/passwordHash, src/lib/sms
notes:
- implementation firebase, passed once against the real Firebase: wrong code refused, a network cut survived, the same code then completed, no account left behind (2027-01-01, a local build opened under an authorized https name). Trying it in development: open the app under an authorized https domain, not localhost (Firebase's docs exclude localhost for phone auth; our sends from localhost were refused with INVALID_APP_CREDENTIAL, in an automated browser) → docs/setup, the SMS guide
- people already verified stay verified; screens and the purchase condition are unchanged; a page opened before the deploy needs one reload
- limits of sending, every implementation: Japan only by default, one send per number per 60 s, 5 per number and 10 per user in 24 h, 100 per IP in 1 h; refusal 429 (400 for the country)
- phoneVerification firebase needs the 6 NEXT_PUBLIC_FIREBASE_* values and MY_SERVICE_ACCOUNT_KEY, with auth: local too; without keys = two warning lines at start; none = 503, and together with the purchase condition phoneVerified unverified users cannot buy
- own passwords: old hashes still verify and are rewritten at the next login. An older build refuses a rewritten password until a reset → no rollback past this point, keep old and new instances together only shortly. src/utils/hash.ts is unchanged
- no real send through Twilio has been made yet
- userService.update answers 409 for a number another user has; intents set_login_phone left in auth_intents are closed by the cron
