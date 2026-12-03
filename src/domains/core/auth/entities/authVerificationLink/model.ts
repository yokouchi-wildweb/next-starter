// src/domains/core/auth/entities/authVerificationLink/model.ts

import type { AuthVerificationLinkTable } from "./drizzle";

/** 確かめのリンクの行 */
export type AuthVerificationLinkRow = typeof AuthVerificationLinkTable.$inferSelect;
