# DOWNSTREAM NOTICE id:20270101-124504-phone-number-release
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261111-131531-backend-auth.1-s02 | commit:- (this commit)
date: 2027-01-01T12:45:04+09:00
severity: action-required
checkpoint: phone-number-release
change: [every fork] a withdrawn person's phone number is free again, one number is one number however it is written, the answer "already in use" is limited, one failing table no longer stops the expiry sweep
why: numbers of people who left before are still held, and rows may still be stored as +810...
required_actions:
1. `git grep -nE "normalizePhoneSearchQuery|updateOwnPhoneNumber|withdrawUser|expiry: |E.164形式で" -- src`: normalizePhoneSearchQuery -> phoneSearchForms (gives the forms to match by prefix); updateOwnPhoneNumber needs ip (string or null); withdrawUser answers 409 when the status is no longer fromStatus; own code that takes a number uses PhoneNumberSchema (user entities/phoneNumber.ts), a comparison with a stored number phoneNumberForms
2. after the deploy, once per stage: `pnpm task user:free-ended-phone-numbers` (dry run is the default, counts only), show the counts to the human, on their yes `-- --apply`. People without a history are kept and counted apart: run `pnpm task user:status-history-backfill` first, then again; --include-unknown only when the human says that none of them was banned
3. rows stored as +810... (read only): `pnpm ops db inspect query "SELECT count(*) AS national_zero, count(b.id) AS both_forms FROM users a LEFT JOIN users b ON b.phone_number = '+81' || substr(a.phone_number, 5) WHERE a.phone_number LIKE '+810%'"`. national_zero 0 = done. both_forms 0 = the rows may be rewritten to +81... with the human's yes. both_forms > 0 = two people hold one number: the human asks who holds it, clears the other one in the admin screen, then the rewrite. Until then nothing breaks: the check and the search meet both forms
verify: `pnpm typecheck`; a new dry run of 2 shows 0 to clear
manual_steps: -
refs: order 76
notes:
- a phone number alone no longer stops a person from collecting sign-up rewards again after withdrawing
- a banned person's number is kept; a person who signed up again, or whose withdrawal was undone, confirms the number again; a fork whose purchase needs a confirmed phone (purchase condition phoneVerified, e.g. oripa-do, pandora): those people confirm again before they can buy
- the limits of the in-use answer without SMS: userConfig.account.phoneInUseLimits (10 per user in 24 h, 100 per IP in 1 h); with SMS a reached limit is answered (429) before the duplicate check
- expiry sweep: a failed table is named in the run's failure and the others go on
- rule text, CLAUDE.md STACK: "auth: firebase-auth + jwt" -> "auth: own passwords or firebase-auth (backend selection key auth) + jwt"
- src/domains/core/legal/examples/privacy.ts has a new line after the contractors line: 「・電話番号の確認のため、電話番号を SMS の送信を行う事業者（外国の事業者を含みます）に提供する場合」; a fork whose users confirm a phone number by SMS compares its own published policy and asks the human
- the auth mails that tell a time (password changed, login added and so on) now show Japanese time; before, the server's zone
- the message for a number in a wrong form is now 「電話番号を正しい書式で入力してください」
