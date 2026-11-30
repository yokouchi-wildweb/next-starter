// src/domains/core/auth/services/server/identity/index.ts
// 身元の入口: 確かめた身元 → 利用者(auth.bindIdentity: 作り手 2 つと型・判定。makeBoundIdentity は出さない)と、
// 身元つきの作成・身元で引く・発行元で絞る一覧(auth.identityServices、D15(a))。発行元 → 今の列の読み替え(./issuerReading.ts)は出さない
export { bindVerifiedIdentity } from "./bindVerifiedIdentity";
export { createWithIdentity, type CreateWithIdentityInput, type CreateWithIdentityResult } from "./createWithIdentity";
export { findByIdentity, type IdentityKey } from "./findByIdentity";
export { listByIssuer, type ListByIssuerOptions, type ListByIssuerResult } from "./listByIssuer";
export { trustSystemIdentity, type SystemTrustReason } from "./trustSystemIdentity";
export { isBoundIdentity, type BoundIdentity, type BoundUser } from "./boundIdentity";
// 身元の節目(auth.identityLifecycle): 受け口 identityLifecycle の走らせ手。linked は createWithIdentity が走らせる、unlinked は K3 から
export { runIdentityLifecycle } from "./lifecycle";
export type {
  IdentityLifecycleEventBase,
  IdentityLifecycleEvents,
  IdentityLifecycleItem,
  IdentityLifecycleMilestone,
} from "@/domains/core/auth/types";
