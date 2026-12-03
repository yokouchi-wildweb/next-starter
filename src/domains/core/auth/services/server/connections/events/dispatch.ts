// src/domains/core/auth/services/server/connections/events/dispatch.ts
// 提供元の出来事の受け取りの記録 1 行を処理の項目(増設点 connectionEvents)へ渡す。
// 受け口(./receive.ts)は providerEvent の processReceipt で、後で流す側(cron provider-event-replay)は providerEvent の
// 増設点 providerEventProcessors の auth の項目(plugs/providerEventProcessors/connectionEvents.ts、頭 "connection:")で、同じ processConnectionEvent を呼ぶ。
// 1 行 = 1 つの取引(providerEvent が押さえ → これ → 処理済みの印): 出来事の主の身元を (issuer, subject) で引く
//   → 提供元 × 種類が合う項目を並びの順に呼ぶ(身元が無くても呼ぶ。門番で閉じたドメインの項目は外す)。投げたら取引ごと戻り、providerEvent が数える

import { gate } from "@/featureGate";
import type { DbTransaction } from "@/lib/crud/server";
import { providerEventService, type PendingReceipt } from "@/domains/core/providerEvent/services/server";

import type { ConnectionEventHandler, ConnectionEventIdentity } from "../../../../types";
import { connectionEvents } from "../../../../extensions/connectionEvents";
import { findIdentity } from "../store";
import { fromStoredEvent } from "./storedEvent";

/** 提供元の出来事の受け取りの記録の provider の頭(後ろは提供元の項目の名前) */
export const CONNECTION_RECEIPT_PREFIX = "connection:";

/** 提供元の項目の名前 → 受け取りの記録の provider */
export const connectionReceiptProvider = (providerName: string) => `${CONNECTION_RECEIPT_PREFIX}${providerName}`;

/** 開いたドメインの項目のうち、提供元 × 種類が合う物(並び = 生成の一覧の順) */
export function connectionEventHandlersFor(provider: string, kind: string): ConnectionEventHandler[] {
  return gate
    .plugs(connectionEvents)
    .map((entry) => entry.plug)
    .filter((handler) => handler.provider === provider && handler.kinds.includes(kind));
}

/** 押さえた記録 1 行を項目へ(providerEvent の取引の中。投げれば取引ごと戻る) */
export async function processConnectionEvent(receipt: PendingReceipt, tx: DbTransaction): Promise<void> {
  if (!receipt.provider.startsWith(CONNECTION_RECEIPT_PREFIX)) {
    throw new Error(`提供元の出来事の記録でない(${receipt.provider})`);
  }
  const provider = receipt.provider.slice(CONNECTION_RECEIPT_PREFIX.length);
  const event = fromStoredEvent(receipt.payload);
  const row = event.subject ? await findIdentity({ issuer: event.issuer, subject: event.subject }, tx) : null;
  const identity: ConnectionEventIdentity | null = row
    ? { id: row.id, userId: row.user_id, issuer: row.issuer, subject: row.subject }
    : null;
  const ctx = { provider, event, identity, userId: identity?.userId ?? null, receiptId: receipt.id };
  for (const handler of connectionEventHandlersFor(provider, event.kind)) {
    await handler.handle(ctx, tx);
  }
}

/** 受け取りの記録 1 行を処理する(投げない: 失敗は providerEvent が数える) */
export async function dispatchConnectionEventReceipt(receiptId: string) {
  return (await providerEventService.processReceipt(receiptId, processConnectionEvent)).status;
}
