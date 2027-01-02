---
paths:
  - "src/lib/googleTag/**"
  - "src/config/lib/googleTag.config.ts"
  - "src/**/plugs/googleTagChannels/**"
---
# lib/googleTag
what: Google tag (gtag.js) for GA4 and Google Ads: two trackers of @/lib/webTracking (ga4 = category measurement, googleAds = category ads) and the ads conversions (@/lib/googleTag: useGoogleAdsConversion, trackGoogleAdsConversion)
use: always (sends nothing until the ids are set and webTracking opens the category)
change: counterpart = src/config/lib/googleTag.config.ts (measurementId, adsId, conversions, ignoreReferrerPaths, ignoreReferrerDomains) | add = channel rows as items of googleTagChannels in your own domain's plugs/
rules:
using:
- ids_in_config: tag ids and conversion labels are given only in the config values file: env as the literal process.env.NEXT_PUBLIC_* (values differ per stage), a conversion label may also be a plain string (it is public)
- one_ga_path: this tag is the only path to GA4; never add a second one (Firebase Analytics, GTM, a pasted snippet) with the same id
- ga4_history: keep GA4's enhanced measurement "page changes based on browser history events" off (it double-counts page_view)
- render_wired: the root layout renders @/wiring/googleTag as a child of WebTrackingRoot (the googleTagChannels list, narrowed by the gate: closed userAcquisition = no channel rows)
- fire_named: conversions fire through useGoogleAdsConversion (dedup by name + transactionId when given, else once per mount and name) | your own conversion = one line in the config's conversions, its name then types fire | trackGoogleAdsConversion has no dedup
- ga_ads_features: GA4's ads features (remarketing, signals for ads) need the category ads open; while it is closed the tag tells Google to refuse them
- ga_admin_too: (recommended) also list the ignored referrer domains in GA4's referral exclusion settings (the code side covers only this lib's tag)
editing:
- send_to_always: every event names its one destination in send_to (without it gtag sends to every registered id)
- conversion_page: a conversion held for consent is sent with the page it happened on, never the page shown when it is sent
- url_before_script: the cleaned page_location and page_referrer are set before the script loads, and put on every event sent here
- no_domains: the lib reads no domain; the channel table is passed in
read: env and where conversions fire → Usage | functions → API | own conversion, config, channel rows → Extension | registration order, ads refusal, referrer and invite handling → Internals
