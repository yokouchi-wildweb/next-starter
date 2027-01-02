# DOWNSTREAM NOTICE id:20270102-122635-bulk-grant-reason-text
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261026-152333-shared-shelf.4r | commit:- (this commit)
date: 2027-01-02T12:26:35+09:00
severity: info
checkpoint: bulk-grant-reason-text
resolves: 20270102-122418-bulk-grant-reason-reaches-user, 20270102-114658-spinner-comment-path
change: the reason field of the bulk grant dialog (bulkWalletGrantAction) now says that users see the reason: 理由(履歴に残り、ユーザーにも表示されます), before 理由(履歴と監査に残ります) | words and comments only, no change to grants, messages or the API
- pnpm task wallet:bulk-grant / wallet:reverse-history: the error for a missing --reason and the wallet README say the same
- bulkGrant.ts comment and wallet README: upstream sends no message itself, a fork can send one through walletBalanceChanged, the reason reaches the users as typed
- the comment of src/lib/globalLoader/spinner.ts names the present place Overlays/Spinner
why: the reason is shown on the user's history screen, and a fork's own message may carry it too; an admin who read only "history and audit" could type an internal note
required_actions: none
verify: -
manual_steps: -
refs: src/domains/core/wallet/README.md, src/domains/core/wallet/Extension.md (walletBalanceChanged)
notes: -
