// src/domains/core/messaging/services/server/sendMessage/promotionEmail.ts
//
// 宣伝のメール(D229・D233)の経路の判定を 1 か所に: 種別の性質 consentRequired(promotion)× 送信チャンネルの性質 promotionConsent(上流は email)。
// 送る時の判定(stops.ts)・送る画面の選択肢と送る口の絞り(門が閉なら外す)・人数の見込み(同意した人で数える)が同じ判定を読む。鍵の名前は比べない

import { DomainError } from "@/lib/errors";
import { kindTraits, type MessageChannel } from "@/lib/messaging";

/** 門 messagingPromotionEmail が閉の間に送る口が断る時の文 */
export const PROMOTION_EMAIL_CLOSED_MESSAGE = "宣伝のメールは今使えません(機能 messagingPromotionEmail が閉じています)";

/** その種別 × 送信チャンネルが宣伝のメールの確かめを受けるか */
export function isPromotionConsentChannel(
  channels: Readonly<Record<string, MessageChannel>>,
  kind: string | null | undefined,
  channel: string,
): boolean {
  return Boolean(kindTraits(kind)?.consentRequired) && Boolean(channels[channel]?.promotionConsent);
}

/** 渡した経路のうち宣伝のメールの確かめを受ける経路(並びはそのまま) */
export function promotionConsentChannelsOf(
  channels: Readonly<Record<string, MessageChannel>>,
  kind: string | null | undefined,
  keys: readonly string[],
): string[] {
  return keys.filter((key) => isPromotionConsentChannel(channels, kind, key));
}

/** 送る画面に出す・送る口が受ける経路: 門が閉なら宣伝のメールの経路を外す(開・他の種別はそのまま。並びはそのまま) */
export function offeredChannels(
  channels: Readonly<Record<string, MessageChannel>>,
  kind: string | null | undefined,
  keys: readonly string[],
  open: boolean,
): string[] {
  return open ? [...keys] : keys.filter((key) => !isPromotionConsentChannel(channels, kind, key));
}

/**
 * 管理の送る口で明示で指定した経路を確かめる: 門が閉の間に宣伝のメールの経路を指定したら 400
 * @throws DomainError(400)
 */
export function assertOfferedChannels(
  channels: Readonly<Record<string, MessageChannel>>,
  kind: string | null | undefined,
  requested: readonly string[],
  open: boolean,
): void {
  if (open) return;
  if (requested.some((key) => isPromotionConsentChannel(channels, kind, key))) {
    throw new DomainError(PROMOTION_EMAIL_CLOSED_MESSAGE, { status: 400 });
  }
}
