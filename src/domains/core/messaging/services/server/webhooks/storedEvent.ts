// src/domains/core/messaging/services/server/webhooks/storedEvent.ts
// 受け取りの記録(providerEvent)の provider と payload の形: provider = "messaging:<送信チャンネル>:<提供元>"、
// payload = 正規化した事件(ChannelWebhookEvent を JSON にした物、occurredAt は ISO の文字列、元の事件は raw に)。
// 後で流す側(cron provider-event-replay)は本文を検証し直さず、この形から事件を戻して当てる

import type { ChannelWebhookEvent } from "@/lib/messaging";

/** 受け取りの記録の provider の頭 */
export const MESSAGING_RECEIPT_PREFIX = "messaging:";

export function messagingReceiptProvider(channel: string, provider: string): string {
  return `${MESSAGING_RECEIPT_PREFIX}${channel}:${provider}`;
}

/** 記録の provider から送信チャンネルを読む(形が違えば投げる) */
export function channelOfReceiptProvider(receiptProvider: string): string {
  const [head, channel, provider] = receiptProvider.split(":");
  if (`${head}:` !== MESSAGING_RECEIPT_PREFIX || !channel || !provider) {
    throw new Error(`連絡の webhook の記録でない(${receiptProvider})`);
  }
  return channel;
}

/** 記録に書く形 */
export type StoredChannelWebhookEvent = Omit<ChannelWebhookEvent, "occurredAt"> & { occurredAt: string };

export function toStoredWebhookEvent(event: ChannelWebhookEvent): StoredChannelWebhookEvent {
  return { ...event, occurredAt: event.occurredAt.toISOString() };
}

/** 記録の payload から事件を戻す。形の合わない payload(この形より前の記録の生の事件など)は投げる(失敗として数え、上限で隔離) */
export function fromStoredWebhookEvent(payload: unknown): ChannelWebhookEvent {
  const value = payload as Partial<StoredChannelWebhookEvent> | null;
  if (
    !value ||
    typeof value.provider !== "string" ||
    typeof value.providerEventId !== "string" ||
    typeof value.type !== "string" ||
    typeof value.occurredAt !== "string"
  ) {
    throw new Error("受け取りの記録の payload が連絡の webhook の事件の形でない");
  }
  return {
    provider: value.provider,
    providerMessageId: typeof value.providerMessageId === "string" ? value.providerMessageId : null,
    deliveryId: typeof value.deliveryId === "string" ? value.deliveryId : null,
    providerEventId: value.providerEventId,
    type: value.type,
    address: typeof value.address === "string" ? value.address : null,
    occurredAt: new Date(value.occurredAt),
    raw: value.raw,
  };
}
