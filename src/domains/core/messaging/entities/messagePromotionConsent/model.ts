// src/domains/core/messaging/entities/messagePromotionConsent/model.ts

import { MessagePromotionConsentTable } from "./drizzle";
import { MESSAGE_PROMOTION_CONSENT_STATES } from "./schema";

export type MessagePromotionConsentState =
  (typeof MESSAGE_PROMOTION_CONSENT_STATES)[number];
export type MessagePromotionConsent =
  typeof MessagePromotionConsentTable.$inferSelect;
export type MessagePromotionConsentInsert =
  typeof MessagePromotionConsentTable.$inferInsert;
