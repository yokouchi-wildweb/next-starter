// src/domains/core/messaging/entities/messagePromotionConsent/schema.ts

/** 宣伝のメールの同意の状態(message_promotion_consents.state)。行なし = まだ無い(宣伝のメールを送らない) */
export const MESSAGE_PROMOTION_CONSENT_STATES = ["granted", "withdrawn"] as const;
