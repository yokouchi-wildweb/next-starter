// src/domains/core/messaging/services/server/promotionConsent/index.ts
//
// 宣伝のメールの同意の service の結び(本物の部品)。登録の欄の項目・公開の部品の API・配信停止・送る時の判定が呼ぶ。
// 呼び手の取引の中で書く時は tx を渡す(登録の取引など)

import { gate } from "@/featureGate";
import { DomainError } from "@/lib/errors";

import { messagingConfig } from "../../../config";
import type { TransactionClient } from "@/lib/drizzle";

import { createPromotionConsentService } from "./consentService";
import type { PromotionConsentView } from "./dto";
import { createDrizzlePromotionConsentStore, drizzlePromotionConsentStore } from "./store";

const service = createPromotionConsentService<TransactionClient>({
  store: drizzlePromotionConsentStore,
  storeOn: createDrizzlePromotionConsentStore,
  isOpen: () => gate.enabled("messagingPromotionEmail"),
  retainDaysAfterClose: () => messagingConfig.promotionConsent.retainDaysAfterClose,
  now: () => new Date(),
});

export const grantPromotionConsent = service.grant;
export const withdrawPromotionConsent = service.withdraw;
export const promotionConsentStateOf = service.stateOf;
export const promotionConsentGrantedUserIds = service.grantedUserIds;

/** 画面の鍵(履歴の surface): 英小文字で始まる英数字・_・-・.・:、64 字まで */
const SURFACE_PATTERN = /^[a-z][a-zA-Z0-9_.:-]{0,63}$/;

/** 本人の同意の今(門・状態・文言) */
export async function promotionConsentViewOf(userId: string): Promise<PromotionConsentView> {
  return {
    open: gate.enabled("messagingPromotionEmail"),
    state: await service.stateOf(userId),
    text: messagingConfig.promotionConsent.label,
  };
}

/**
 * 公開の部品・hook から本人が同意する(source component)。文言は client から受けず設定の値(GET で見せた文)、版は自動。
 * @throws DomainError(400) 画面の鍵の誤り / (404) 門 messagingPromotionEmail が閉
 */
export async function grantPromotionConsentFromComponent(userId: string, rawSurface: unknown): Promise<PromotionConsentView> {
  if (typeof rawSurface !== "string" || !SURFACE_PATTERN.test(rawSurface)) {
    throw new DomainError("画面の鍵(surface)が正しくありません", { status: 400 });
  }
  const result = await service.grant({ userId, surface: rawSurface, source: "component", text: messagingConfig.promotionConsent.label });
  if (!result.recorded && result.reason === "closed") throw new DomainError("見つかりません", { status: 404 });
  return promotionConsentViewOf(userId);
}

/** 退会・削除の節目(userLifecycle の項目が呼ぶ) */
export const closePromotionConsentOfUser = service.closeAccount;
/** 再登録の節目(userLifecycle の項目が呼ぶ) */
export const reopenPromotionConsentOfUser = service.reopenAccount;

export { createPromotionConsentService, promotionConsentTextVersion } from "./consentService";
export type {
  GrantPromotionConsentInput,
  PromotionConsentResult,
  PromotionConsentService,
  PromotionConsentServiceDeps,
  WithdrawPromotionConsentInput,
} from "./consentService";
export { createDrizzlePromotionConsentStore, drizzlePromotionConsentStore } from "./store";
export type { PromotionConsentView } from "./dto";
export type { PromotionConsentEventAdd, PromotionConsentStore } from "./types";
