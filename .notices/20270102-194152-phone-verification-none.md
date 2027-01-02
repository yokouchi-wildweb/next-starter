# DOWNSTREAM NOTICE id:20270102-194152-phone-verification-none
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261106-115003-fork-init-redesign.1-setup | commit:- (this commit)
date: 2027-01-02T19:41:52+09:00
severity: action-required
checkpoint: phone-verification-none
change: (1) upstream's own backend-selection.json selects phoneVerification "none" (was "firebase"), so a new fork starts without phone verification and without Firebase in its setup table. (2) The setup service firebase also shows when the feature chatRoom is open, whatever the phone verification choice.
why: backend-selection.json is each repo's own file (type 5 self): your choice must stay as it was through the take-in
required_actions:
1. after the take-in: `git diff HEAD~1 -- backend-selection.json` (or against your version before the merge) → phoneVerification is unchanged | it changed → `pnpm workflow backend-selection set phoneVerification <your previous value>`
2. `pnpm generate extensions` → the two files in src/lib/phoneVerificationBackend/extensions/ name your own choice
verify: `pnpm workflow backend-selection show` prints your previous choice for phoneVerification, and `pnpm check extensions` passes
manual_steps: -
refs: backend-selection.json, src/lib/firebase/plugs/setupServices/firebase.ts, scripts/workflow/backend-selection/README.md, docs/setup/services/firebase.md
notes: to use or try SMS verification where "none" is selected, run `pnpm workflow backend-selection set phoneVerification firebase` (or twilio) before opening the feature; the same holds in a repo that opens features through env FEATURE_GATE_OPEN (next-starter's own development included). With "none", starting a phone check fails. `backend-selection fill` still writes firebase for a repo whose table lacks the key. Choices read on 2027-01-02: next-vnx, TriQ and 88-base already none; oripa-do, pandora and boardgame-site firebase.
