// src/domains/core/auth/services/server/identity/index.ts
// 確かめた身元 → 利用者(auth.bindIdentity)の入口。作り手 2 つと型・判定だけ(makeBoundIdentity は出さない)
export { bindVerifiedIdentity, type BindVerifiedIdentityOptions } from "./bindVerifiedIdentity";
export { trustSystemIdentity, type SystemTrustReason } from "./trustSystemIdentity";
export { isBoundIdentity, type BoundIdentity, type BoundUser } from "./boundIdentity";
