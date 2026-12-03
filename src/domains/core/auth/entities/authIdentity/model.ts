// src/domains/core/auth/entities/authIdentity/model.ts

import type { AuthIdentityTable } from "./drizzle";

/** 身元の行 */
export type AuthIdentityRow = typeof AuthIdentityTable.$inferSelect;
