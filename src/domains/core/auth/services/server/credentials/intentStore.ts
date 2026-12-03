// src/domains/core/auth/services/server/credentials/intentStore.ts
//
// 資格の操作の意図の表(auth_intents)の読み書き。① の意図を積む・アカウントの id を足す・閉じるは
// 自分の短い書き込み(呼び手の取引を使わない)、③ の閉じは呼び手の本体の取引(tx)で書く。秘密(パスワード)は受け取らない

import { and, asc, eq, gt, lt, or } from "drizzle-orm";

import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";

import { AuthIntentTable, type AuthIntentOperation, type AuthIntentStatus } from "../../../entities/authIntent/drizzle";
import type { AuthIntentRow } from "../../../entities/authIntent/model";

export type OpenIntentInput = {
  operation: AuthIntentOperation;
  providerType: string;
  userId?: string | null;
  accountId?: string | null;
  /** 目標の値(メール・電話)。パスワードは渡さない */
  target?: string | null;
};

/** 閉じ方 */
type Closing = Exclude<AuthIntentStatus, "pending">;

/** last_error に残す短い文(提供元の誤りの名前と文の頭) */
export function describeIntentError(error: unknown): string {
  const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return text.slice(0, 500);
}

export const intentStore = {
  /** ① 意図を積む(自分の短い書き込み) */
  async open(input: OpenIntentInput): Promise<string> {
    const [row] = await db
      .insert(AuthIntentTable)
      .values({
        operation: input.operation,
        provider_type: input.providerType,
        user_id: input.userId ?? null,
        account_id: input.accountId ?? null,
        target: input.target ?? null,
      })
      .returning({ id: AuthIntentTable.id });
    return row.id;
  },

  /** 作ったアカウントの id を足す(② の直後。照合が後始末に使う) */
  async recordAccount(id: string, accountId: string): Promise<void> {
    await db.update(AuthIntentTable).set({ account_id: accountId, updated_at: new Date() }).where(eq(AuthIntentTable.id, id));
  },

  /** pending の意図を閉じる(tx を渡せばその取引で = ③)。閉じた行は変えない(何度呼んでも同じ) */
  async close(
    id: string,
    status: Closing,
    options: { userId?: string | null; error?: string | null; tx?: DbTransaction } = {},
  ): Promise<void> {
    const now = new Date();
    await (options.tx ?? db)
      .update(AuthIntentTable)
      .set({
        status,
        closed_at: now,
        updated_at: now,
        ...(options.userId ? { user_id: options.userId } : {}),
        ...(options.error !== undefined ? { last_error: options.error } : {}),
      })
      .where(and(eq(AuthIntentTable.id, id), eq(AuthIntentTable.status, "pending")));
  },

  /** 照合: before より前に積んだ pending を古い順に limit 件(after = 前のページの最後の行の後から) */
  async listStale(before: Date, limit: number, after?: { createdAt: Date; id: string }): Promise<AuthIntentRow[]> {
    return db
      .select()
      .from(AuthIntentTable)
      .where(
        and(
          eq(AuthIntentTable.status, "pending"),
          lt(AuthIntentTable.created_at, before),
          after
            ? or(
                gt(AuthIntentTable.created_at, after.createdAt),
                and(eq(AuthIntentTable.created_at, after.createdAt), gt(AuthIntentTable.id, after.id)),
              )
            : undefined,
        ),
      )
      .orderBy(asc(AuthIntentTable.created_at), asc(AuthIntentTable.id))
      .limit(limit);
  },
};

export type IntentStore = typeof intentStore;
