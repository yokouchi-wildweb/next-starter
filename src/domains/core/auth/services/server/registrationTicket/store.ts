// src/domains/core/auth/services/server/registrationTicket/store.ts
// 登録の券の表(auth_registration_tickets)を読み書きするただ 1 か所。券の値はハッシュだけを書く(平文は httpOnly の Cookie の中だけ)

import { and, eq, gt } from "drizzle-orm";

import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";

import { AuthRegistrationTicketTable } from "../../../entities/drizzle";

export type TicketRow = typeof AuthRegistrationTicketTable.$inferSelect;
export type TicketInsert = Omit<typeof AuthRegistrationTicketTable.$inferInsert, "id" | "created_at">;

/** 表の口(テストは偽物を渡す) */
export type RegistrationTicketStore = {
  insert(row: TicketInsert, now: Date, tx?: DbTransaction): Promise<TicketRow>;
  /** 期限内の券(無い・期限切れは null) */
  findLive(tokenHash: string, now: Date, tx?: DbTransaction): Promise<TicketRow | null>;
  /** 消せた = true */
  remove(id: string, tx?: DbTransaction): Promise<boolean>;
};

const executor = (tx?: DbTransaction) => tx ?? db;

export const drizzleRegistrationTicketStore: RegistrationTicketStore = {
  async insert(row, now, tx) {
    const [inserted] = await executor(tx)
      .insert(AuthRegistrationTicketTable)
      .values({ ...row, created_at: now })
      .returning();
    if (!inserted) throw new Error("registrationTicket: 券の行を書けなかった");
    return inserted;
  },
  async findLive(tokenHash, now, tx) {
    const [row] = await executor(tx)
      .select()
      .from(AuthRegistrationTicketTable)
      .where(and(eq(AuthRegistrationTicketTable.token_hash, tokenHash), gt(AuthRegistrationTicketTable.expires_at, now)))
      .limit(1);
    return row ?? null;
  },
  async remove(id, tx) {
    const removed = await executor(tx)
      .delete(AuthRegistrationTicketTable)
      .where(eq(AuthRegistrationTicketTable.id, id))
      .returning({ id: AuthRegistrationTicketTable.id });
    return removed.length > 0;
  },
};
