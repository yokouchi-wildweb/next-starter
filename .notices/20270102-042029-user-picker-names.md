# DOWNSTREAM NOTICE id:20270102-042029-user-picker-names
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261026-152333-shared-shelf.4r | commit:- (this commit)
date: 2027-01-02T04:20:29+09:00
severity: info
checkpoint: user-picker-names
fixes: 20270102-015010-load-failure-screens
pick: clean
change: UserAsyncCombobox / UserAsyncMultiSelect no longer stay on the skeleton when the selected user could not be read or is gone: the same texts, reason and reload button as the asyncCombobox / asyncMultiSelect form fields
- both read the names from value | initialId / initialIds are still accepted and may be left out | a user picked from the list is not asked again, ids are asked 100 at a time
- MessageSendModal: recipients filled from the start (initialRecipients, sending again) show their names in the selected tab
- className of both pickers goes to a wrapper div around the input and the notice, no longer to the input's own div | other div props stay on the input
- useUserAsyncOptionSource also returns selectedNames (failed, error, isLoading, isReloading, reload) | its initialOptions stays undefined after a failure
- new public parts for a picker of your own: useSelectedOptionNames (reads the names) + SelectedNames (shows them), both from @/components/Input/AsyncOptionSource
why: since load-failure-screens a value without a name shows a skeleton, and these two pickers never said that the reading had failed or found nobody
required_actions: none
verify: -
manual_steps: -
refs: src/components/Input/README.md, src/domains/core/user/components/common/userPickers.selected.test.tsx
notes: a caller of useUserAsyncOptionSource that draws its own AsyncComboboxInput / AsyncMultiSelectInput: wrap it in SelectedNames with selectedNames | your own pickers on AsyncComboboxInput (not for users) keep the skeleton until you give a name or unresolvedLabel: the two new parts do both
