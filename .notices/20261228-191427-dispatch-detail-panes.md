# DOWNSTREAM NOTICE id:20261228-191427-dispatch-detail-panes
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261108-120538-system-messaging-templates.4 | commit:(this commit)
date: 2026-12-28T19:14:27+09:00
severity: info
checkpoint: dispatch-detail-panes
change: the admin dispatch detail modal (AdminDispatchDetailModal) shows the preview fixed in a left pane and the tabs summary / deliveries / readers on the right (D248), through the new public part DispatchDetailPanes (AdminDispatchDetail container uses it too). DISPATCH_DETAIL_TABS / dispatchDetailTabs no longer include "preview". The modal is a Modal 1200px / 85vh (was a TabbedModal 1000px). The footer DispatchActions is one row: state line left, size-sm buttons right, vertically centered. DispatchOperations no longer takes stateLine (the state line is drawn by DispatchActions; data-slot dispatch-state-line kept there) and draws data-slot dispatch-operations only when an operation is available
why: a fork composing its own dispatch detail from these parts (tabs table, DispatchOperations with stateLine) sees the change
required_actions: none
verify: -
manual_steps: -
refs: src/domains/core/messaging/components/AdminDispatchDetail/index.tsx; src/domains/core/messaging/components/AdminDispatchDetailModal/index.tsx; src/domains/core/messaging/components/common/DispatchOperations/index.tsx; council 20261108-120538-system-messaging-templates sheet 10 (order 30)
notes: a fork that passed stateLine to DispatchOperations draws it itself with dispatchStateLine(dispatch) (constants/dispatchOperations); a fork that mapped dispatchDetailTabs to its own tabs renders DispatchBodyBlock beside them (or uses DispatchDetailPanes)
