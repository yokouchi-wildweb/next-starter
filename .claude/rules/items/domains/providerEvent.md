---
paths:
  - "src/domains/core/providerEvent/**"
  - "src/app/api/webhook/**"
  - "src/app/api/cron/provider-event-replay/**"
  - "src/**/plugs/providerEventProcessors/**"
---
# domains/providerEvent
what: the receipt record of provider events arriving by webhook (table provider_event_receipts, unique (provider, event_id)) | providerEventService.recordReceipt / markProcessed / processReceipt / runProviderEventReplay (cron provider-event-replay), entry @/domains/core/providerEvent/services/server
use: always
change: add = <domain>/plugs/providerEventProcessors/<name>.ts (point providerEventProcessors: a receipt prefix + its processing) | provider connection events: auth's receiver + point connectionEvents (items/domains/auth.md)
rules:
using:
- record_before_process: a webhook receiver verifies the signature, then records the receipt, then processes, then marks it processed | a processed duplicate is never processed again
- provider_names: provider = "payment:<provider>" | "connection:<connectionProviders item>" | "messaging:<channel>:<provider>" | eventId = the provider's event id, the raw body's sha256 (eventIdOfBody) only when the contract gives none
- webhook_always: webhook routes declare maintenance "always" | in strict they record only (isFreezeStrict) unless the event completes a payment
- replayable: a receiver whose receipts may wait (strict, failure) records a payload that alone is enough to process, processes it through processReceipt and plugs a providerEventProcessors item with its prefix running the same processing | prefixes never overlap
- claim_in_tx: processReceipt claims the row inside its TX and marks it in the same TX | a failure is counted outside the rolled-back TX | rows at RECEIPT_MAX_ATTEMPTS are quarantined (never replayed)
- mark_on_answer: mark processed only when the answer tells the provider not to resend | a 5xx answer (resend wanted) leaves it unmarked
editing:
- prune_processed: processed receipts older than the retention are deleted by the expiryRules item (pii) | unprocessed rows are kept
read: receivers, provider names → Usage | functions → API | processor items → Extension | retention, strict, quarantine → Internals
