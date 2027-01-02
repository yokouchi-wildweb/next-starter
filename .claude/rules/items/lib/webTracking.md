---
paths:
  - "src/lib/webTracking/**"
  - "src/config/lib/webTracking.config.ts"
---
# lib/webTracking
what: the one entry of browser analytics (@/lib/webTracking, client): a gate per category (measurement, ads, recording), page_view and trackEvent handed to the allowed trackers | not the server-side counts of domains/core/analytics
use: always (sends nothing until the config opens a category)
change: counterpart = src/config/lib/webTracking.config.ts (measurement, ads, recording)
rules:
using:
- banner_owns_choice: a consent banner / CMP stores the choice itself and calls setWebTrackingConsent on load and on change
- always_explicit: "always" (no consent asked) is the fork's explicit choice per category | recording = the visitor's screen and actions are sent
- single_page_view: page_view is sent only by the hub, never by trackEvent or a tracker's own automatic one
editing:
- hub_decides: only the hub reads the gate; a tracker never does | a tracker loads its script in start, never earlier
- no_vendor: the lib names no vendor, script or env; that belongs to the tracker
- never_throw: a tracker's failure never reaches the page or another tracker
read: send an event, connect a banner → Usage | functions, tracker type → API | config → Extension | when start, stop and page_view run → Internals
