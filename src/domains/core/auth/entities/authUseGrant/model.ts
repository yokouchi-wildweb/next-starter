// src/domains/core/auth/entities/authUseGrant/model.ts

import type { AuthUseGrantTable } from "./drizzle";

/** 用途の許可の行 */
export type AuthUseGrantRow = typeof AuthUseGrantTable.$inferSelect;
