# DOWNSTREAM NOTICE id:20261204-131701-signup-consent-fields
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261108-120538-system-messaging-templates.4 | commit:(this commit)
date: 2026-12-04T13:17:01+09:00
severity: action-required
checkpoint: signup-consent-field
change: auth gains the public part SignupConsentFields (@/domains/core/auth/components/Registration, props control + slots) that renders the open signup consent slots (receptacle signupConsents: each item with a label that is active now) as one checkbox each bound to consents.<name> (default unchecked, separate from terms). The upstream registration form (components/Registration/Form.tsx) now renders its slots through it, placed after the terms field and before the submit button; upstream behavior is unchanged
why: a fork that copied the registration form into signup/register/_components/ did not get the consent fields the auth notice added to the upstream form, so its users are never asked for promotion-email consent (messaging marketingConsent, shown only while messagingPromotionEmail is open) and a fork that opens promotion emails reaches 0 people; the part lets the copy place them in one line
required_actions:
1. a fork whose registration form is a copy (`git grep -n "useSignupRegistrationForm\|agreeToTerms" -- 'src/app/(user)/(auth)/signup/register/_components'`) adds `<SignupConsentFields control={form.control} slots={consentSlots} />` (form and consentSlots = the return of useSignupRegistrationForm) after its terms field and before the submit button, and imports it from `@/domains/core/auth/components/Registration`; a copy that still maps consentSlots by hand may keep it or switch to the part. A fork that uses the upstream form has nothing to do
verify: pnpm typecheck passes; with `pnpm ops features set messagingPromotionEmail on` in development the /signup/register page shows the checkbox labelled with promotionConsent.label (unchecked) after the terms field, and with it off the checkbox is gone
manual_steps: -
refs: src/domains/core/auth/components/Registration/SignupConsentFields.tsx; src/domains/core/auth/API.md (部品); src/domains/core/messaging/plugs/signupConsents/marketingConsent.ts; council 20261108-120538-system-messaging-templates sheet 05 (D231 D234)
notes: the part only renders; which slots exist is decided by the loader's signupConsentSlots (closed or inactive items never arrive)
