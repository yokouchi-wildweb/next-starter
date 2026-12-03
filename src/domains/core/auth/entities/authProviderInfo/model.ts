// src/domains/core/auth/entities/authProviderInfo/model.ts

import type { AuthProviderInfoTable } from "./drizzle";

/** 提供元の情報の行 */
export type AuthProviderInfoRow = typeof AuthProviderInfoTable.$inferSelect;
