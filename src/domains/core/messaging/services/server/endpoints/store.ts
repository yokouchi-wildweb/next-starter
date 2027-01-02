// src/domains/core/messaging/services/server/endpoints/store.ts

import { and, desc, DrizzleQueryError, eq } from "drizzle-orm";

import { db } from "@/lib/drizzle";

import { MessageEndpointTable } from "../../../entities/drizzle";
import { isUuidText } from "../dispatchId";
import type { MessageEndpointStore } from "./types";

/**
 * 書き込みの失敗を、値を持たない誤りに替えて投げる。drizzle の誤りの文は SQL の引数(購読の鍵・宛先)を、
 * PostgreSQL の誤りは行の値を含み、そのままだとサーバーの記録に出る。cause も残さない
 */
async function withoutValues<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (!(error instanceof DrizzleQueryError)) throw error;
    const code = (error.cause as { code?: unknown } | undefined)?.code;
    throw new Error(`端末の帳簿に書けませんでした(DB ${typeof code === "string" ? code : "不明"})`);
  }
}

export const drizzleMessageEndpointStore: MessageEndpointStore = {
  async findByChannelAddress(channel, address) {
    const [row] = await db
      .select()
      .from(MessageEndpointTable)
      .where(and(eq(MessageEndpointTable.channel, channel), eq(MessageEndpointTable.address, address)))
      .limit(1);
    return row ?? null;
  },
  async insert(values) {
    const [row] = await withoutValues(async () =>
      db
        .insert(MessageEndpointTable)
        .values(values)
        .onConflictDoNothing({ target: [MessageEndpointTable.channel, MessageEndpointTable.address] })
        .returning(),
    );
    return row ?? null;
  },
  async updateOwned(id, ownerUserId, patch) {
    const [row] = await withoutValues(async () =>
      db
        .update(MessageEndpointTable)
        .set(patch)
        .where(and(eq(MessageEndpointTable.id, id), eq(MessageEndpointTable.user_id, ownerUserId)))
        .returning(),
    );
    return row ?? null;
  },
  async deleteOwn(userId, id) {
    // uuid の形でない id は無い登録(呼び手が 404)
    if (!isUuidText(id)) return false;
    const rows = await db
      .delete(MessageEndpointTable)
      .where(and(eq(MessageEndpointTable.id, id), eq(MessageEndpointTable.user_id, userId)))
      .returning({ id: MessageEndpointTable.id });
    return rows.length > 0;
  },
  async listOwn(userId) {
    return db
      .select()
      .from(MessageEndpointTable)
      .where(eq(MessageEndpointTable.user_id, userId))
      .orderBy(desc(MessageEndpointTable.createdAt));
  },
  async deleteAllOfUser(userId, tx) {
    await tx.delete(MessageEndpointTable).where(eq(MessageEndpointTable.user_id, userId));
  },
};
