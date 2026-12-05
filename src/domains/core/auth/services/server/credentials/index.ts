// src/domains/core/auth/services/server/credentials/index.ts
// 資格の操作(D58 (1)): 意図 → 提供元 → 本体の 3 段。照合は ./reconcile.ts(cron auth-intent-reconcile)
export { createCredentialOps, credentialOps, type CreatedCredentialAccount, type CredentialAccount, type CredentialIntent, type CredentialOps } from "./ops";
