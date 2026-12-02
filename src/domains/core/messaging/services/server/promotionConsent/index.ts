// src/domains/core/messaging/services/server/promotionConsent/index.ts
//
// 宣伝のメールの同意の service の結び(本物の部品)。登録の欄の項目・公開の部品の API・配信停止・送る時の判定が呼ぶ。
// 呼び手の取引の中で書く時は tx を渡す(登録の取引など)

import { gate } from "@/featureGate";
import type { TransactionClient } from "@/lib/drizzle";

import { createPromotionConsentService } from "./consentService";
import { createDrizzlePromotionConsentStore, drizzlePromotionConsentStore } from "./store";

const service = createPromotionConsentService<TransactionClient>({
  store: drizzlePromotionConsentStore,
  storeOn: createDrizzlePromotionConsentStore,
  isOpen: () => gate.enabled("messagingPromotionEmail"),
  now: () => new Date(),
});

export const grantPromotionConsent = service.grant;
export const withdrawPromotionConsent = service.withdraw;
export const promotionConsentStateOf = service.stateOf;
export const promotionConsentGrantedUserIds = service.grantedUserIds;

export { createPromotionConsentService, promotionConsentTextVersion } from "./consentService";
export type {
  GrantPromotionConsentInput,
  PromotionConsentResult,
  PromotionConsentService,
  PromotionConsentServiceDeps,
  WithdrawPromotionConsentInput,
} from "./consentService";
export { createDrizzlePromotionConsentStore, drizzlePromotionConsentStore } from "./store";
export type { PromotionConsentEventAdd, PromotionConsentStore } from "./types";
