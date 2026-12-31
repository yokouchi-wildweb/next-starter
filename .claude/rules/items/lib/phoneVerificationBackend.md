---
paths:
  - "src/lib/phoneVerificationBackend/**"
  - "src/**/plugs/phoneVerification/**"
  - "src/**/plugs/phoneVerificationClient/**"
  - "src/config/lib/phoneVerificationBackend.config.ts"
---
# lib/phoneVerificationBackend
what: the phone confirmation port (key phoneVerification): send a code, check it, return the confirmed number | selecting points phoneVerification (server) and phoneVerificationClient (client), one key picks both, none selectable
- upstream implementations: firebase, twilio (sends through lib sms) | makers for a provider that only sends (the lib makes and checks the code), a fake and one contract for both sides
- entries: @/lib/phoneVerificationBackend (makers for an implementation, the text of the message), @/lib/phoneVerificationBackend/server, @/lib/phoneVerificationBackend/client, @/lib/phoneVerificationBackend/points (types), @/lib/phoneVerificationBackend/node (contract, fake)
use: always
change: select = pnpm workflow backend-selection set phoneVerification <name> (both points) | add an implementation = <your lib>/plugs/phoneVerification/<name>.ts and plugs/phoneVerificationClient/<name>.ts, same name (declaration + adapter), passing phoneVerificationContract
- a provider that only sends → createCodeSenderAdapter({ implementation, isConfigured, deliver }) + createCodeSenderClientAdapter
- the service name in the text → serviceName in src/config/lib/phoneVerificationBackend.config.ts
rules:
using:
- via_adapter: callers use getPhoneVerificationAdapter().bind(store) / getPhoneVerificationClientAdapter().bind({ requestCode }), never a plugs item or the generated extensions file | tests swap with the two set…Override functions and createFakePhoneVerification
- not_a_login: a phone proof only confirms the number for the user already logged in | never accept it as a login or password-change credential, never link the number to a provider account
- caller_owns_policy: send limits, allowed countries, duplicate numbers, the users write and texts are the calling domain's | the limits run inside the server call behind requestCode, before anything is sent
- deliver_only: deliver sends the text and returns once the provider accepted, else throws (rate limited / invalidNumber by the port's errors, any other = unavailable) | it never logs or keeps the number or the code
  - an unclear result (time limit, cut on the way) → return, never throw: the text often arrives and a throw ends its code | never send again by itself
- one_text: the message = phoneCodeText(code), a fork's own sender too | service name, code, life, no phone number, no URL, one SMS (70 UTF-16 units): only the name is shortened
- both_kinds: a caller passes the start result and the proof through untouched and never branches on the selected implementation | a wrong code may be rejected by the client confirm or by the server confirm: treat both as "type it again"
- clear_on_unmount: the screen calls challenge.clear() on unmount and before a resend | a wrong code or a network failure keeps the provider's parts alive for a retry
- discard_after_write: call confirmed.discard({ isAppAccount }) after your own write, succeeded or failed | isAppAccount answers true for an account id that is a users.id or has an identity row, and throws when it cannot tell (the account is then kept)
editing:
- no_reach: the lib imports no @/domains, no @/config, no @/business (its values come through @lib-config) and no lib authBackend | neither port requires anything of the other
- default_instance_untouched: the firebase client works on its own in-memory instance per confirmation and disposes it on every path except a wrong code or a network failure while checking | it takes only the public options from the default app, never its auth
- phone_token_only: the firebase server accepts only a revocation-checked token of the phone method, with the same number, inside PHONE_PROOF_MAX_AGE_SECONDS | an unknown method is refused
- discard_narrow: delete only an account made by this sign-in, phone alone, without email, denied by isAppAccount | any doubt keeps it | it never throws
- neutral_failures: every client failure is a rejected, rate limited, failed (invalidNumber, humanCheckFailed, unavailable, network) or unsupported error, or what requestCode threw | an unknown provider error = unavailable, the original in cause
- code_core: the code rules (6 random digits, 5 min, 5 tries, one use) live only in codeCore.ts | it stores digests that cover the challenge id | a try is taken before the compare | a new code ends the older ones only after the provider accepted it, a failed send ends the new one only
  - tries used up = exhausted, never invalid | what deliver threw never reaches an error or a log but its name
- code_store_only: the core reaches storage and the secret only through the PhoneCodeStore given to bind | firebase never calls it
- makers_entry: the makers stay in the entry "." and import no selected item (./server and ./client load it: a cycle) | "." also loads in the browser: Web Crypto, no node module
- quiet_logs: no phone number, code, token, account id or raw error message in a log line, only the error's name
- client_items_light: a client item never loads a browser SDK at import | isConfigured without the SDK, the SDK by a lazy import inside the operations
- unsupported_throws: a proof or start kind an implementation does not handle throws PhoneVerificationUnsupportedError
read: calls on the screen and server, selection, fake, contract → Usage | shapes, errors, implementations → API | an own sender, adding an implementation → Extension | the code core, instance lifetime, accepted tokens, which accounts stay → Internals
