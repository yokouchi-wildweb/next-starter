// src/domains/core/auth/services/server/connections/events/storedEvent.ts
// 受け取りの記録(provider_event_receipts)の payload に置く出来事の形: 提供元の項目が解いた ConnectionEvent を JSON にした物。
// 後で流す側は本文を解き直さず(署名の確かめは受けた時に済んでいる)この形から出来事を戻す

import type { ConnectionEvent } from "@/lib/authBackend/points";

/** 記録に書く形(occurredAt は ISO の文字列) */
export type StoredConnectionEvent = Omit<ConnectionEvent, "occurredAt"> & { occurredAt: string };

export function toStoredEvent(event: ConnectionEvent): StoredConnectionEvent {
  return { ...event, occurredAt: event.occurredAt.toISOString() };
}

/** 記録の payload から出来事を戻す。形の合わない payload は投げる(処理の失敗として数え、上限で隔離) */
export function fromStoredEvent(payload: unknown): ConnectionEvent {
  const value = payload as Partial<StoredConnectionEvent> | null;
  if (
    !value ||
    typeof value.issuer !== "string" ||
    typeof value.eventId !== "string" ||
    typeof value.kind !== "string" ||
    typeof value.occurredAt !== "string" ||
    !(typeof value.subject === "string" || value.subject === null)
  ) {
    throw new Error("受け取りの記録の payload が提供元の出来事の形でない");
  }
  return {
    issuer: value.issuer,
    subject: value.subject,
    eventId: value.eventId,
    kind: value.kind,
    occurredAt: new Date(value.occurredAt),
    payload: value.payload,
  };
}
