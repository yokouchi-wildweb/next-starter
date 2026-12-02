// src/domains/core/messaging/services/server/promotionConsent/store.ts
//
// 宣伝のメールの同意の DB の読み書き(drizzle)。渡した db か取引(executor)の上に作る(指令 08 の送る store と同じ形)

import { and, eq, inArray, isNotNull, isNull } from "drizzle-orm";

import { db, type TransactionClient } from "@/lib/drizzle";

import { UserTable } from "@/domains/core/user/entities/drizzle";

import {
  MessagePromotionConsentEventTable,
  MessagePromotionConsentTable,
  MessagePromotionConsentTextTable,
} from "../../../entities/drizzle";
import type { PromotionConsentStore } from "./types";

/** store が読み書きする先: 大域の db か取引 */
export type PromotionConsentStoreExecutor = typeof db | TransactionClient;

const C = MessagePromotionConsentTable;
const E = MessagePromotionConsentEventTable;
const T = MessagePromotionConsentTextTable;

export function createDrizzlePromotionConsentStore(executor: PromotionConsentStoreExecutor): PromotionConsentStore {
  return {
    async findState(userId) {
      const [row] = await executor.select({ state: C.state }).from(C).where(eq(C.user_id, userId)).limit(1);
      return row?.state ?? null;
    },

    async findGranted(userIds) {
      if (userIds.length === 0) return [];
      const rows = await executor
        .select({ userId: C.user_id })
        .from(C)
        .where(and(inArray(C.user_id, [...new Set(userIds)]), eq(C.state, "granted")));
      return rows.map((row) => row.userId);
    },

    async findAddress(userId) {
      const [row] = await executor.select({ email: UserTable.email }).from(UserTable).where(eq(UserTable.id, userId)).limit(1);
      return row?.email ?? null;
    },

    async insertText(textVersion, text) {
      await executor.insert(T).values({ text_version: textVersion, text }).onConflictDoNothing({ target: T.text_version });
    },

    async insertEvent(event) {
      const [row] = await executor
        .insert(E)
        .values({
          user_id: event.userId,
          action: event.action,
          occurred_at: event.occurredAt,
          surface: event.surface,
          source: event.source,
          text_version: event.textVersion,
          address: event.address,
          source_dispatch_id: event.sourceDispatchId,
        })
        .returning({ id: E.id });
      return row.id;
    },

    async upsertState(userId, state, eventId, at) {
      await executor
        .insert(C)
        .values({ user_id: userId, state, changed_at: at, last_event_id: eventId })
        .onConflictDoUpdate({ target: C.user_id, set: { state, changed_at: at, last_event_id: eventId } });
    },

    async deleteState(userId) {
      await executor.delete(C).where(eq(C.user_id, userId));
    },

    async markRetain(userId, until) {
      await executor.update(E).set({ retain_until: until }).where(and(eq(E.user_id, userId), isNull(E.retain_until)));
    },

    async clearRetain(userId) {
      await executor.update(E).set({ retain_until: null }).where(and(eq(E.user_id, userId), isNotNull(E.retain_until)));
    },

    async transaction(work) {
      return executor.transaction((tx) => work(createDrizzlePromotionConsentStore(tx)));
    },
  };
}

/** 大域の db の上の store */
export const drizzlePromotionConsentStore = createDrizzlePromotionConsentStore(db);
