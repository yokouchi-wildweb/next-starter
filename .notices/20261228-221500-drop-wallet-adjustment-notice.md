# DOWNSTREAM NOTICE id:20261228-221500-drop-wallet-adjustment-notice
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261108-120538-system-messaging-templates.4 | commit:(this commit)
date: 2026-12-28T22:15:00+09:00
severity: breaking
checkpoint: drop-wallet-adjustment-notice
change: the wallet balance adjustment notice is abolished (D249). Removed: message wallet.adjustmentNotice (src/domains/core/wallet/plugs/messages/adjustmentNotice.ts), category walletAdjusted (plugs/messagingCategories/walletAdjusted.ts), services/server/notification/sendAdjustmentNotification.ts (adjustmentNoticeVars) and adjustmentNotificationFormat.ts (CHANGE_METHOD_LABELS, REASON_LABEL, formatDelta; formatAmount moved to notification/amountFormat.ts). walletConfig loses notifyOnAdjust and adjustmentNotification; POST /api/admin/wallet/[userId]/adjust no longer notifies. Bulk grant loses notify everywhere: POST /api/admin/wallet/bulk/grant body notify, pnpm task wallet:bulk-grant --notify, BulkGrantParams.notify, BulkGrantResult.notified / notifyFailed (and BulkGrantRunResult), the "付けた人に知らせを送る" checkbox of bulkWalletGrantAction
why: a fork that overrides the removed message or category, sets the removed walletConfig keys, imports the removed files or passes / reads bulk grant notify fails typecheck or the overrides check
required_actions:
- delete src/domains/core/wallet/plugs/messages/adjustmentNotice.override.ts and src/domains/core/wallet/plugs/messagingCategories/walletAdjusted.override.ts if present, then pnpm generate extensions and pnpm generate registry
- remove notifyOnAdjust and adjustmentNotification from src/config/domains/wallet.config.ts if set
- remove notify from bulk grant calls (walletService.bulkGrant, useBulkGrantWallet().trigger, walletClient.bulkGrant, the task's --notify in runbooks) and stop reading notified / notifyFailed
- imports of formatAmount from notification/adjustmentNotificationFormat → notification/amountFormat; other imports from the removed files: drop them (to tell users of a change, send from the admin send screen)
verify: pnpm typecheck passes; git grep -n "adjustmentNotice\|walletAdjusted\|notifyOnAdjust\|adjustmentNotification\|notifyFailed" src prints nothing of your own
manual_steps: - (optional) old message_dispatches rows with message_key wallet.adjustmentNotice / category walletAdjusted read as an unknown message (no label) and may be deleted
refs: src/domains/core/wallet/README.md 管理者操作時のユーザー通知; src/domains/core/wallet/API.md; council 20261108-120538-system-messaging-templates sheet 12 (order 32)
notes: lib.overrides-to-simple.ts keeps its frozen RECIPES naming the old key (past migration record)
