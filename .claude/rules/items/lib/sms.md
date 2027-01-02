---
paths:
  - "src/lib/sms/**"
  - "src/config/lib/sms.config.ts"
---
# lib/sms
what: sends one text message to one number: the sender type SmsSender, the Twilio implementation (createTwilioSmsSender), a fake for tests | entries @/lib/sms/server, @/lib/sms/node (fake)
use: when a server part sends an SMS itself | the confirmation of a phone number → lib/phoneVerificationBackend, messages to users → messaging (its channel sms sends through this lib)
change: values → src/config/lib/sms.config.ts | another provider → your own lib building an SmsSender (for messages: messaging's replace point smsSender)
rules:
using:
- three_outcomes: send returns accepted | unknown | refused, handle all three | unknown = it may still arrive: never resend by yourself without accepting a double, never report it as a sure failure
- caller_owns_policy: the text, the allowed countries, the limits and what unknown means are the caller's | what to log too: reason and the provider's number only, never the number or the text
- not_configured: missing keys throw SmsNotConfiguredError at send, before any call | isConfigured names the missing env and never throws
- valid_for: validForSeconds = how long the text still means something
editing:
- knows_no_use: the lib never names what a text is for, imports no @/domains, no @/business | env only through the config values file, read at call time
- one_request: one send = at most one HTTP request | no retry, no followed redirect
- unknown_vs_refused: refused only on a clear answer or when the connection surely never opened | any doubt = unknown | a 2xx is accepted whatever its body
- silent: no log line in the lib | no key, number, text or original error (cause) in an error or a result
read: calls and the fake → Usage | outcomes → API | how Twilio's answers are read → Internals
