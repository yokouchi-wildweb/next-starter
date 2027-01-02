---
paths:
  - "src/lib/webTracking/**"
  - "src/config/lib/webTracking.config.ts"
  - "src/**/plugs/webTrackers/**"
---
# lib/webTracking
what: the one entry of browser analytics (@/lib/webTracking, client): a gate per category (measurement, ads, recording), page_view and trackEvent handed to the allowed trackers | not the server-side counts of domains/core/analytics
use: always (sends nothing until the config opens a category)
change: counterpart = src/config/lib/webTracking.config.ts (measurement, ads, recording, secretParams) | add = a tracker as an item of webTrackers in your own domain's or lib's plugs/
rules:
using:
- banner_owns_choice: a consent banner / CMP stores the choice itself and calls setWebTrackingConsent on load and on change
- always_explicit: "always" (no consent asked) is the fork's explicit choice per category | recording = the visitor's screen and actions are sent
- secret_params: a page that carries a secret in its URL (one-time link value, pairing code) → its parameter name is in secretParams (a fork adds its own)
- once_only_sends: something that happens once and must not be lost to a pending consent (an ads conversion) → sendWhenAllowed, never trackEvent
- single_page_view: page_view is sent only by the hub, never by trackEvent or a tracker's own automatic one
editing:
- clean_url: the hub removes secretParams before a tracker sees a URL | a vendor script that reads location itself and cannot be given a value → readsUrl: true, and it hands start's secretParams to the vendor's own masking (on an in-app move the vendor may send the URL before stop)
- url_from_location: the hub reads the page from window.location in one place, also before every event, so an event never carries the previous page
- title_wait: right after a move document.title is empty → the hub holds page_view until it is set (at most 2 s), later events and sendWhenAllowed queue behind it in order | a next move or pagehide sends at once | start / stop / resume never wait
- hub_decides: only the hub reads the gate; a tracker never does | a tracker loads its script in start, never earlier
- no_vendor: the lib names no vendor, script or env; that belongs to the tracker
- never_throw: a tracker's failure never reaches the page or another tracker
read: send an event, connect a banner → Usage | functions, tracker type → API | config, add a tracker → Extension | when start, stop and page_view run → Internals
