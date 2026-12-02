// src/domains/core/messaging/entities/messagePromotionConsentText/model.ts

import { MessagePromotionConsentTextTable } from "./drizzle";

export type MessagePromotionConsentText =
  typeof MessagePromotionConsentTextTable.$inferSelect;
export type MessagePromotionConsentTextInsert =
  typeof MessagePromotionConsentTextTable.$inferInsert;
