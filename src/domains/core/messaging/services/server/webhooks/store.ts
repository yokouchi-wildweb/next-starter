// src/domains/core/messaging/services/server/webhooks/store.ts

import { and, eq } from "drizzle-orm";

import type { DbTransaction } from "@/lib/crud/server";
import { db as defaultDb } from "@/lib/drizzle";

import { MessageDeliveryTable, MessageEventTable } from "../../../entities/drizzle";
import { MessageDispatchTable } from "../../../entities/drizzle";
import { MessageSuppressionTable } from "../../../entities/drizzle";
import { MESSAGE_ALL } from "../../../constants/domain";
import type { WebhookDeliveryRow, WebhookStore } from "./applyEvents";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const columns = {
  id: MessageDeliveryTable.id,
  status: MessageDeliveryTable.status,
  address: MessageDeliveryTable.address,
  sent_at: MessageDeliveryTable.sent_at,
  delivered_at: MessageDeliveryTable.delivered_at,
  failed_at: MessageDeliveryTable.failed_at,
  opened_at: MessageDeliveryTable.opened_at,
  clicked_at: MessageDeliveryTable.clicked_at,
  complained_at: MessageDeliveryTable.complained_at,
};

/** 本物の表の store。tx を渡すとその取引の中で読み書きする(受け取りの記録の処理済みの印と同じ取引で当てる) */
export function createDrizzleWebhookStore(tx?: DbTransaction): WebhookStore {
  const db = tx ?? defaultDb;
  return {
  async findDelivery({ provider, providerMessageId, deliveryId }) {
    if (providerMessageId) {
      const [row] = await db
        .select(columns)
        .from(MessageDeliveryTable)
        .where(
          and(eq(MessageDeliveryTable.provider, provider), eq(MessageDeliveryTable.provider_message_id, providerMessageId)),
        )
        .limit(1);
      if (row) return row as WebhookDeliveryRow;
    }
    if (deliveryId && UUID_PATTERN.test(deliveryId)) {
      const [row] = await db.select(columns).from(MessageDeliveryTable).where(eq(MessageDeliveryTable.id, deliveryId)).limit(1);
      if (row) return row as WebhookDeliveryRow;
    }
    return null;
  },
  async insertEvent({ deliveryId, provider, type, occurredAt, providerEventId, payload }) {
    // 配達から送信・連絡の鍵・送信チャンネルを写す(購読の絞りと MessageEvent の値。照合できない事件は null)
    const [owner] = deliveryId
      ? await db
          .select({
            dispatchId: MessageDeliveryTable.dispatch_id,
            channel: MessageDeliveryTable.channel,
            messageKey: MessageDispatchTable.message_key,
          })
          .from(MessageDeliveryTable)
          .innerJoin(MessageDispatchTable, eq(MessageDispatchTable.id, MessageDeliveryTable.dispatch_id))
          .where(eq(MessageDeliveryTable.id, deliveryId))
          .limit(1)
      : [];
    const rows = await db
      .insert(MessageEventTable)
      .values({
        delivery_id: deliveryId,
        dispatch_id: owner?.dispatchId ?? null,
        message_key: owner?.messageKey ?? null,
        channel: owner?.channel ?? null,
        provider,
        type,
        occurred_at: occurredAt,
        provider_event_id: providerEventId,
        payload,
      })
      .onConflictDoNothing({ target: [MessageEventTable.provider, MessageEventTable.provider_event_id] })
      .returning({ id: MessageEventTable.id });
    return rows.length > 0;
  },
  async updateDelivery(id, patch) {
    await db
      .update(MessageDeliveryTable)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(MessageDeliveryTable.id, id));
  },
  async addSuppression({ channel, addressHash, reason, providerEventId, source }) {
    await db
      .insert(MessageSuppressionTable)
      .values({ channel, address_hash: addressHash, reason, scope: MESSAGE_ALL, source, provider_event_id: providerEventId })
      .onConflictDoNothing({
        target: [MessageSuppressionTable.channel, MessageSuppressionTable.address_hash, MessageSuppressionTable.scope],
      });
  },
  };
}
