// src/domains/core/auth/entities/authPasswordCredential/model.ts

import type { AuthPasswordCredentialTable } from "./drizzle";

/** パスワードの資格の行 */
export type AuthPasswordCredentialRow = typeof AuthPasswordCredentialTable.$inferSelect;
