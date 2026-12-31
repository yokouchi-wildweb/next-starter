// src/domains/core/phoneVerification/entities/phoneVerificationCode/model.ts

import type { PhoneVerificationCodeTable } from "./drizzle";

/** 確認コードの行 */
export type PhoneVerificationCodeRow = typeof PhoneVerificationCodeTable.$inferSelect;
