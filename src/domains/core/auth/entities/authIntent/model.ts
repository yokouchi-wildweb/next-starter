// src/domains/core/auth/entities/authIntent/model.ts

import type { AuthIntentTable } from "./drizzle";

/** 資格の操作の意図の行 */
export type AuthIntentRow = typeof AuthIntentTable.$inferSelect;
