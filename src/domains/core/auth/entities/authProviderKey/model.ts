// src/domains/core/auth/entities/authProviderKey/model.ts

import type { AuthProviderKeyTable } from "./drizzle";

/** 提供元の鍵の行 */
export type AuthProviderKeyRow = typeof AuthProviderKeyTable.$inferSelect;
