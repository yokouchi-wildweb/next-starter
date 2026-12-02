"use client";

// src/domains/core/messaging/services/client/promotionConsentClient.ts
//
// 本人の宣伝のメールの同意の API(/api/me/messaging/promotion-consent)。GET = 門・状態・文言 / POST = 同意(門が閉なら 404)

import axios from "axios";

import { normalizeHttpError } from "@/lib/errors";

import type { PromotionConsentView } from "@/domains/core/messaging/services/server/promotionConsent/dto";

export type { PromotionConsentView };

const PATH = "/api/me/messaging/promotion-consent";

/** 本人の同意の今 */
export async function getPromotionConsent(): Promise<PromotionConsentView> {
  try {
    const res = await axios.get<PromotionConsentView>(PATH);
    return res.data;
  } catch (error) {
    throw normalizeHttpError(error, "宣伝のメールの同意を読めませんでした");
  }
}

/** 同意する(surface = 取った画面の鍵)→ 同意の後の今 */
export async function grantPromotionConsent(surface: string): Promise<PromotionConsentView> {
  try {
    const res = await axios.post<PromotionConsentView>(PATH, { surface });
    return res.data;
  } catch (error) {
    throw normalizeHttpError(error, "宣伝のメールの同意を記録できませんでした");
  }
}
