---
paths:
  - "src/domains/core/providerEvent/**"
  - "src/app/api/webhook/**"
---
# domains/providerEvent
what: the receipt record of provider events arriving by webhook (table provider_event_receipts, unique (provider, event_id)) | providerEventService.recordReceipt / markProcessed / receive + the queue claimUnprocessed / recordFailure / listUnprocessed, entry @/domains/core/providerEvent/services/server
use: always
change: none | provider connection events: the auth receiver /api/webhook/[provider] + auth point connectionEvents (items/domains/auth.md)
rules:
using:
- record_before_process: a webhook receiver verifies the signature, then records the receipt, then processes, then marks it processed (providerEventService.receive) | a processed duplicate is never processed again
- provider_names: provider = "payment:<provider>" | a connectionProviders item name ("line") | "messaging:<channel>:<provider>" | eventId = the provider's event id, the raw body's sha256 (eventIdOfBody) only when the contract gives none
- webhook_always: webhook routes declare maintenance "always" | in strict they record only (recordOnlyWhenStrict) unless the event completes a payment
- claim_in_tx: a processor that may race another (receiver × replay) claims the row with claimUnprocessed inside its TX and marks it in the same TX | a failure is counted with recordFailure outside the rolled-back TX | rows at RECEIPT_MAX_ATTEMPTS are quarantined (never listed)
- mark_on_answer: mark processed only when the answer tells the provider not to resend | a 5xx answer (resend wanted) leaves it unmarked
editing:
- prune_processed: processed receipts older than the retention are deleted by the expiryRules item (pii) | unprocessed rows are kept
read: receivers, provider names → Usage | functions → API | retention, strict → Internals
