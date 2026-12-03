// src/domains/core/legal/entities/termsConsent/model.ts

import type { LegalTermsConsentTable } from "./drizzle";

/** 規約の同意の記録の行 */
export type LegalTermsConsentRow = typeof LegalTermsConsentTable.$inferSelect;
