# DOWNSTREAM NOTICE id:20270102-015010-load-failure-screens
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261026-152333-shared-shelf.4r | commit:- (this commit)
date: 2027-01-02T01:50:10+09:00
severity: info
checkpoint: load-failure-screens
moved: src/domains/core/messaging/components/common/PreferenceFetchState/index.tsx -> src/components/Overlays/Loading/LoadPendingNotice.tsx; src/components/Overlays/Loading/Spinner.tsx -> src/components/Overlays/Spinner.tsx
resolves: 20270102-010621-crud-hooks-is-loaded
change: screens that read by themselves (money, locks, relation choices, messaging, tags, coupon categories, audit logs) show a failed or running load as such (reason + reload button), never as 0, none or "not issued" | new shared part LoadPendingNotice (@/components/Overlays/Loading)
- part: { isLoading, error, fallbackMessage, onReload, reloadLabel?, size?, className? } | loading, or the reason + a reload button | messaging's PreferenceFetchState is gone (its props onRetry → onReload, texts passed in)
- Spinner is its own unit now (Overlays/Spinner, so that Button and Overlays/Loading form no cycle) | keep importing it from @/components/Overlays/Loading
- screens: InviteCode, CurrencyPurchase, WalletBalance, WalletPurchase, AdminWalletAdjustModal, AdminUserManageModal status tab, bank transfer review list | data already shown stays when a later reload fails
- bank transfer (bank_transfer_inhouse): not pickable while its state is being read, pickable with a note after a failure (the server refuses a second one)
- useRelationOptions: a failed relation shows the reason + a reload button in its own field (FieldConfig optionsFailure), 403 stays an empty list | generated Fields get it with no regeneration | it also returns reload, and error is now set on a failure
- BelongsToFieldButton, BelongsToManyFieldButton and the two bulk ones: a reload button after a failure, never open with no choices
- useCouponIssuerUsageHistory, useCouponIssuerRewardHistory: after a switch of the issuer the earlier issuer's rows and total are never returned | paging within one issuer is unchanged
- audit log headers: 「合計 - 件」 until something was read | coupon create / edit: reason + reload in the category field (useCouponCategories also returns isValidating, reload) | user create / edit: the tag field is hidden only when there are truly no tags | UserTagList: 「タグ n 件」 while the names are not read
- dispatch list: a read count is a number, 「-」 (none exists), loading or 「取得できません」; counts already read stay while the list grows | useMessagingAnalyticsDispatchReads also returns hasAnswer(id), isValidating; rows keeps the earlier ids' rows while a new set loads | DispatchRow: optional readCountState
- inbox bell: a 「-」 mark after a failure (InboxBell optional countFailed, useInboxBell returns countFailed) | 「すべて既読にする」 can be pressed when the count could not be read (useInboxList returns canMarkAll)
- useMessageTemplateModal: versions -> versionsQuery (the whole result of useMessageTemplateVersions) | AdminMessageOverrideList keeps its rows when a later reload fails
- AsyncComboboxInput: a value whose name is not known yet shows a skeleton, no longer the placeholder | new optional prop unresolvedLabel (AsyncMultiSelectInput too) | asyncCombobox / asyncMultiSelect form fields show the reason + reload under the input
- core/components.md existing_parts: one line added (data not loaded yet or failed to load)
why: a failure read as 0 or "none" leads to a wrong decision about money, a lock or a relation
required_actions: none
verify: -
manual_steps: -
refs: src/components/Overlays/Loading/README.md, src/lib/formSuite/README.md (関連の選択肢), src/lib/crud/components/Buttons/README.md, order 20270102-010621-crud-hooks-is-loaded
notes: your own copies keep the old behavior | oripa-do and pandora: src/app/(user)/(protected)/mypage/invite/_components/InviteCode.tsx shows "not issued" and 0 people on a failure (inviteCode undefined = not read yet, null = not issued) | a caller of AsyncComboboxInput that holds a value but never gives its name (initialOption) now shows the skeleton: pass initialOption, or a text as unresolvedLabel | a repo with its own LoadPendingNotice may switch to the shared one: pass the hook's values as props, no state object
