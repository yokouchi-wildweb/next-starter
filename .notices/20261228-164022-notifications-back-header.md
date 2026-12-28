# DOWNSTREAM NOTICE id:20261228-164022-notifications-back-header
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261108-120538-system-messaging-templates.4 | commit:(this commit)
date: 2026-12-28T16:40:22+09:00
severity: info
checkpoint: notifications-back
change: the default /mypage/account/notifications screen (MyPageAccountNotificationsScreen) now shows the user part AccountPageHeader (back to /mypage + the heading 通知設定) like the other mypage screens; its UserPageTitle became srOnly so one heading is visible. Looks only, no behavior change
why: the notification settings screen was the only mypage screen with no way back
required_actions: none
verify: -
manual_steps: -
refs: src/app/(user)/(protected)/mypage/account/notifications/_screen/MyPageAccountNotificationsScreen.tsx; src/app/(user)/(protected)/mypage/account/email/_screen/MyPageAccountEmailScreen.tsx (the same shape); council 20261108-120538-system-messaging-templates sheet 06
notes: a fork that replaced this screen in _components/ does not get it; it may use the same shape (UserPageTitle srOnly, then Stack gap md with AccountPageHeader title 通知設定 backHref /mypage and MessagePreferences)
