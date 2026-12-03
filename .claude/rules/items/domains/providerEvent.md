---
paths:
  - "src/domains/core/providerEvent/**"
  - "src/app/api/webhook/**"
---
# domains/providerEvent
what: the receipt record of provider events arriving by webhook (table provider_event_receipts, unique (provider, event_id)) | providerEventService.recordReceipt / markProcessed / receive, entry @/domains/core/providerEvent/services/server
use: always
change: none (the generic receiver and its handlers come later; until then → /order <direct parent>)
rules:
using:
- record_before_process: a webhook receiver verifies the signature, then records the receipt, then processes, then marks it processed (providerEventService.receive) | a processed duplicate is never processed again
- provider_names: provider = "payment:<provider>" | "line" | "messaging:<channel>:<provider>" | eventId = the provider's event id, the raw body's sha256 (eventIdOfBody) only when the contract gives none
- webhook_always: webhook routes declare maintenance "always" | in strict they record only (recordOnlyWhenStrict) unless the event completes a payment
- mark_on_answer: mark processed only when the answer tells the provider not to resend | a 5xx answer (resend wanted) leaves it unmarked
editing:
- prune_processed: processed receipts older than the retention are deleted by the expiryRules item (pii) | unprocessed rows are kept
read: receivers, provider names → Usage | functions → API | retention, strict → Internals
