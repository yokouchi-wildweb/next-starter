# DOWNSTREAM NOTICE id:20261229-105006-connections-wallet-texts
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:main | commit:(this commit)
date: 2026-12-29T10:50:06+09:00
severity: info
checkpoint: connections-wallet-texts
resolves: 20261229-104737-connections-addlabel-and-adjust-reason-text
change: wallet admin adjust modal (src/domains/core/wallet/components/AdminWalletAdjustModal/index.tsx): the reason description 「ユーザーに通知するメッセージ用。200文字以内。」 → 「履歴に残り、ユーザーの履歴画面にも表示されます。200文字以内。」 (the adjustment notice was abolished by drop-wallet-adjustment-notice; the reason shows in the user's own wallet history). The connections add button that read 「Xを連携に連携」 needs no change here: it is already gone upstream
why: Mesa line findings F66 / F67 (oripa-do after the auth switch): the reason description named a notice that no longer exists, and the add button read unnaturally
required_actions: none
verify: -
manual_steps: -
refs: src/domains/core/wallet/components/AdminWalletAdjustModal/index.tsx; src/domains/core/wallet/components/WalletHistory/HistoryListItem.tsx; .notices/20261228-221500-drop-wallet-adjustment-notice.md; .notices/20261229-000000-connections-per-provider.md; src/domains/core/userXProfile/plugs/connectionUses/api.ts
notes: the reason description is a literal in the component, no config key — a fork that copied the modal updates its own text. The add button: addLabel became connectLabel 「連携する」 (notice 20261229-000000-connections-per-provider, item 4; a fork that set addLabel in src/config/domains/auth.config.ts renames it per that notice) and the X use api label became 「X への投稿」 (eda7bf4df, in the segment after connections-per-provider) — a fork that takes those segments reads naturally
