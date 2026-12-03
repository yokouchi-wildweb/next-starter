---
paths:
  - "src/domains/core/legal/**"
  - "src/config/domains/legal.config.ts"
---
# domains/legal
what: the legal documents (terms, privacy policy, tradelaw notice): example texts, a per-document mark (sample / own), the filled-in document and the production check, and the terms consent records table legal_terms_consents | entry @/domains/legal/documents (getLegalDocument, getLegalEnactedAtFormat, buildLegalDocument), consent records @/domains/core/legal/services/server
use: always | the pages are closed by the rules pageTerms, pagePrivacyPolicy, pageTradelaw
change: counterpart = src/config/domains/legal.config.ts (`documents.<kind>`, paymentMethods, licenses, enactedAtFormat) | own text = `pnpm ops legal from-example [kind …]` then edit the copy
rules:
using:
- own_before_release: a production build with any document still `source: "sample"` fails pnpm check legal → every document is `own` before release
- own_whole_document: an `own` entry carries its whole `document` (title, sections, enactedAt / lastUpdatedAt in the text) | at least one of lastUpdatedAt / enactedAt is required by type and by the config check (the consent version)
- read_through_entry: readers use @/domains/legal/documents, never LEGAL_CONFIG directly
- consent_records: legal_terms_consents is append only (user, document, version as given, agreed_at) | version = the document's lastUpdatedAt string (enactedAt when absent), never a date type | written only by recordTermsConsents (services/server) in the signup submit TX (new user and rejoin) for CONSENT_LEGAL_DOCUMENT_KINDS (terms, privacy)
editing:
- examples_upstream_only: a fork never edits examples/<kind>.ts | an upstream change to them adds a line to examples/CHANGELOG.md and ships a notice; a fork takes it in by editing its own text
read: pick sample / own, other keys → Extension | filling and readers → API | tests → Verification
