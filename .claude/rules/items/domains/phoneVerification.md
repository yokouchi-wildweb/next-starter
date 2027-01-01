---
paths:
  - "src/domains/core/phoneVerification/**"
---
# domains/phoneVerification
what: SMS verification of a user's phone number on the port phoneVerification (lib phoneVerificationBackend; the mark goes to users.phoneNumber / phoneVerifiedAt; one table phone_verification_codes for codes the server checks), parts PhoneVerification / PhoneVerificationModal, hook usePhoneVerificationModal, API /api/phone-verification/{start,verify}
use: phoneVerification
change: calling codes, resend interval, send limits → src/config/domains/phoneVerification.config.ts | an own SMS sender → an implementation of the port (items/lib/phoneVerificationBackend.md) | else → /order <direct parent>
rules:
using:
- pv_gate_check: a file outside this folder that imports it by value checks the gate itself (gate dependency check)
- pv_recaptcha_slot: the reCAPTCHA slot (`id="phone-verification-recaptcha"`, PHONE_VERIFICATION_RECAPTCHA_CONTAINER_ID) is this domain's root mount plugs/rootMounts/recaptchaSlot.tsx: drawn once at the root, outside any modal, closed with this domain | never inside a modal or a page
editing:
- pv_port_only: sending and checking go only through lib phoneVerificationBackend (./client in the hook, ./server in the services), never the auth port or lib firebase | no provider error name here
- pv_send_guards: every send passes the guards of startPhoneVerification before the port (country, interval, limits per number / user / IP, duplicate) | a refusal by a limit counts nothing and tells the wait, never which limit
  - the 409 "number in use" counts on the user and IP limits only, never on the number's own (else anyone uses up the owner's sends)
  - values only in config.ts + its override | limit keys hold a number or an IP only as a keyed hash (keyedHash.ts), never plain or plainly hashed
- pv_code_store: phone_verification_codes is read and written only in services/server/codeStore.ts, handed to the port by bind | building or passing the store touches no DB: with firebase or none the services work without the table
  - no plain number or code in a row, only keyed hashes | takeTry and use stay one conditional UPDATE each, never a read then a write
  - feature open (any implementation) → db:push before the deploy: a missing table stops the whole expiry-prune run
- pv_session_user_only: a proof shows only who holds the number: verify writes it to the session's user, never links it to a login account
- pv_discard_always: after a proof passed, discard runs before the answer, the write succeeded or failed | its failure never changes the answer
- pv_one_text_table: failure texts = constants/texts.ts by the port's neutral reasons, read by the server errors and the hook | only the port's named errors become 4xx / 503, an outage stays a 500 carrying the error's name only
- pv_clear_challenge: the hook clears the challenge on unmount, reset and once the server accepted a new send (inside requestCode, before the port goes on), and one that arrives after the unmount | a refused send leaves it: the code already received still works
- pv_write_via_user: writes go through user's updatePhoneVerified (duplicate check + base.update audit), never a direct update here
- pv_phone_format: phone input = user's PhoneNumberSchema (gives the one form, +810... → +81...), formatToE164 / formatForDisplay = user utils/phoneNumber, never redefined here
- pv_index_client: index.ts exports client-safe values only (constants, schemas, checks)
- pv_page_independent: the phone page (/mypage/account/phone) never dependsOn this feature: a phone number can be saved without SMS
read: build the flow or a gate before an action → src/domains/core/phoneVerification/components/PhoneVerification/README.md Usage | gate, readers, API → Overview | send guard values, an own sender → Extension | the table, server check, writes, reach of the guards → Internals | tests → Verification
