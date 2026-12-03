// src/domains/core/auth/services/server/identity/backfill/index.ts
// 身元の表の埋め戻しと確認の入口(移行 auth:identity-backfill・auth:identity-check と切り替えの命令 ../switchCommand.ts が読む)
export { backfillIdentities, runIdentityBackfill, type BackfillDeps, type BackfillResult, type BackfillStage } from "./backfill";
export { checkCounts, checkIdentities, hasUserWithoutIdentity, runIdentityCheck, SWITCH_TABLES, type IdentityCheckReport } from "./check";
