// src/domains/core/providerEvent/services/server/store.ts
// 受け取りの記録の本物の表(provider_event_receipts)
// - drizzleReceiptStore: 記録・処理済みの印(receipts.ts の ReceiptStore)
// - 処理の待ち行列: claimUnprocessed(処理の取引の中で行を押さえる)・recordFailure(取引の外で失敗を数える)・listUnprocessed(後で流す側)

import { and, asc, eq, isNull, like, lt, or, sql } from "drizzle-orm";

import { db, type TransactionClient } from "@/lib/drizzle";

import { ProviderEventReceiptTable } from "../../entities/drizzle";
import type { PendingReceipt } from "../../types";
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

const pendingColumns = {
  id: ProviderEventReceiptTable.id,
  provider: ProviderEventReceiptTable.provider,
  eventId: ProviderEventReceiptTable.event_id,
  payload: ProviderEventReceiptTable.payload,
  attemptCount: ProviderEventReceiptTable.attempt_count,
  receivedAt: ProviderEventReceiptTable.received_at,
};

/**
 * 処理の取引の中で未処理の行を押さえる(FOR UPDATE SKIP LOCKED)。処理済み・ほかの取引が押さえている行は null
 * (受け口と後で流す側が同じ行を 2 度処理しない: 押さえた取引の中で処理して印を付ける)
 */
export async function claimUnprocessed(id: string, tx: TransactionClient): Promise<PendingReceipt | null> {
  const [row] = await tx
    .select(pendingColumns)
    .from(ProviderEventReceiptTable)
    .where(and(eq(ProviderEventReceiptTable.id, id), isNull(ProviderEventReceiptTable.processed_at)))
    .for("update", { skipLocked: true })
    .limit(1);
  return row ?? null;
}

/** 処理の失敗を数える(処理の取引の外で。誤りの文は 1000 字まで)。数えた後の回数を返す */
export async function recordFailure(id: string, error: unknown): Promise<number> {
  const message = (error instanceof Error ? error.message : String(error)).slice(0, 1000);
  const [row] = await db
    .update(ProviderEventReceiptTable)
    .set({ attempt_count: sql`${ProviderEventReceiptTable.attempt_count} + 1`, last_error: message })
    .where(eq(ProviderEventReceiptTable.id, id))
    .returning({ attemptCount: ProviderEventReceiptTable.attempt_count });
  return row?.attemptCount ?? 0;
}

/** LIKE の特別な字を逃がす */
const escapeLike = (value: string) => value.replace(/[\\%_]/g, (char) => `\\${char}`);

/** 後で流す候補: 未処理・失敗が上限の下・receivedBefore より前に受けた行を古い順に(provider は頭 prefixes のどれかで始まる物) */
export async function listUnprocessed(input: {
  prefixes: readonly string[];
  receivedBefore: Date;
  maxAttempts: number;
  limit: number;
}): Promise<PendingReceipt[]> {
  const prefixes = input.prefixes.filter((prefix) => prefix.length > 0);
  if (prefixes.length === 0) return [];
  return db
    .select(pendingColumns)
    .from(ProviderEventReceiptTable)
    .where(
      and(
        isNull(ProviderEventReceiptTable.processed_at),
        or(...prefixes.map((prefix) => like(ProviderEventReceiptTable.provider, `${escapeLike(prefix)}%`))),
        lt(ProviderEventReceiptTable.received_at, input.receivedBefore),
        lt(ProviderEventReceiptTable.attempt_count, input.maxAttempts),
      ),
    )
    .orderBy(asc(ProviderEventReceiptTable.received_at), asc(ProviderEventReceiptTable.id))
    .limit(input.limit);
}
