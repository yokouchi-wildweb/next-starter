# DOWNSTREAM NOTICE id:20261228-190018-channel-only-badges
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261108-120538-system-messaging-templates.4 | commit:(this commit)
date: 2026-12-28T19:00:18+09:00
severity: info
checkpoint: channel-only-badges
change: messaging field badges (D245): the badge 「すべての送信方法で共通」 is gone; a field limited to some channels shows one badge per channel 「<channel label>のみ」 (LayoutFields for templates / send screens, OverrideFieldEditor for system-message texts). The data-slot marks layout-field-common-mark and override-field-common-mark were removed; layout-field-channel-mark / override-field-channel-mark now sit on each per-channel badge. Also: simple's details field label is 「項目と値の表」 (D240) and the system-message list row no longer shows 「編集できる項目 n」 (D246)
why: fork CSS that targets the removed data-slot marks no longer matches
required_actions: none
verify: -
manual_steps: -
refs: src/domains/core/messaging/components/common/LayoutFields/index.tsx; src/domains/core/messaging/components/common/OverrideFieldEditor/index.tsx; src/domains/core/messaging/components/AdminMessageOverrideList/index.tsx; src/domains/core/messaging/plugs/messagingLayouts/simple/layout.ts; council 20261108-120538-system-messaging-templates sheet 09 (order 28)
notes: looks only, no code change needed in forks; a fork whose CSS targets [data-slot=layout-field-common-mark] or [data-slot=override-field-common-mark] drops that rule. Upstream simple / notice fields are not channel-limited, so upstream layouts alone show no 「のみ」 badge
