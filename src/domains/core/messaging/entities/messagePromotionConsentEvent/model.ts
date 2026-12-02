// src/domains/core/messaging/entities/messagePromotionConsentEvent/model.ts

import { MessagePromotionConsentEventTable } from "./drizzle";
import { MESSAGE_PROMOTION_CONSENT_ACTIONS, MESSAGE_PROMOTION_CONSENT_SOURCES } from "./schema";

export type MessagePromotionConsentAction =
  (typeof MESSAGE_PROMOTION_CONSENT_ACTIONS)[number];
export type MessagePromotionConsentSource =
  (typeof MESSAGE_PROMOTION_CONSENT_SOURCES)[number];
export type MessagePromotionConsentEvent =
  typeof MessagePromotionConsentEventTable.$inferSelect;
export type MessagePromotionConsentEventInsert =
  typeof MessagePromotionConsentEventTable.$inferInsert;
