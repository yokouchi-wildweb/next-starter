// src/domains/core/providerEvent/services/server/store.ts
// 受け取りの記録の本物の表(provider_event_receipts)

import { and, eq, sql } from "drizzle-orm";

import { db, type TransactionClient } from "@/lib/drizzle";

import { ProviderEventReceiptTable } from "../../entities/drizzle";
import type { ReceiptStore } from "./receipts";

export const drizzleReceiptStore: ReceiptStore<TransactionClient> = {
  async insert(input, tx) {
    const target = tx ?? db;
    const [inserted] = await target
      .insert(ProviderEventReceiptTable)
      .values({ provider: input.provider, event_id: input.eventId, payload: input.payload ?? {} })
      .onConflictDoNothing({ target: [ProviderEventReceiptTable.provider, ProviderEventReceiptTable.event_id] })
      .returning({ id: ProviderEventReceiptTable.id });
    if (inserted) return { id: inserted.id, duplicate: false, processed: false };
    const [existing] = await target
      .select({ id: ProviderEventReceiptTable.id, processed_at: ProviderEventReceiptTable.processed_at })
      .from(ProviderEventReceiptTable)
      .where(and(eq(ProviderEventReceiptTable.provider, input.provider), eq(ProviderEventReceiptTable.event_id, input.eventId)))
      .limit(1);
    if (!existing) throw new Error(`recordReceipt: 一意の衝突の後に行が無い(${input.provider} ${input.eventId})`);
    return { id: existing.id, duplicate: true, processed: existing.processed_at !== null };
  },
  async markProcessed(id, tx) {
    await (tx ?? db)
      .update(ProviderEventReceiptTable)
      .set({ processed_at: sql`now()` })
      .where(eq(ProviderEventReceiptTable.id, id));
  },
};
