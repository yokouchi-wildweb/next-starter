---
paths:
  - "src/lib/inAppBrowser/**"
---
# lib/inAppBrowser
what: tells from the User-Agent whether a page runs inside an app's in-app browser and how to reopen it in the external browser (detectInAppBrowser, stripReopenMark) | entry @/lib/inAppBrowser
use: always
change: none → /order <direct parent>
rules:
using:
- guidance_only: the detection steers guidance and the reopen action only, never an authz or refusal input (a User-Agent can lie)
- facts_not_policy: the lib returns the app, the OS and the reopen means | which methods count as unusable (connectionProviders inAppBrowserUsable) and the words are the caller's
- reopen_mark_stripped: a page reached through the reopen url drops openExternalBrowser from its URL after load (auth rootMounts item inAppBrowserBanner does it on every page)
editing:
- pure: no window, navigator, document or env read inside the lib | the caller passes ua and url
read: usage → Usage | shapes → API | patterns → Internals
