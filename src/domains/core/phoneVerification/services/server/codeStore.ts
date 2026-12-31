// src/domains/core/phoneVerification/services/server/codeStore.ts
// 確認コードの表 phone_verification_codes を読み書きするただ 1 か所。口 phoneVerification の bind に渡す。
// 作るだけ・渡すだけでは DB に触らない: 実装 firebase・none ではこの表が無くても動く

import { and, eq, gt, isNull, lt, sql } from "drizzle-orm";

import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";
import type { PhoneCodeStore } from "@/lib/phoneVerificationBackend/server";

import { PhoneVerificationCodeTable as Codes } from "../../entities/phoneVerificationCode/drizzle";
import { keyedHash } from "./keyedHash";

const live = (id: string, now: Date) => and(eq(Codes.id, id), isNull(Codes.ended_at), gt(Codes.expires_at, now));

/** tx を渡せばその中で読み書きする(テストが戻すため) */
export function createPhoneCodeStore(tx?: DbTransaction): PhoneCodeStore {
  const executor = tx ?? db;
  return {
    digest: (value) => keyedHash("code", value),

    async create(record) {
      await executor.insert(Codes).values({
        id: record.id,
        user_id: record.userId,
        number_hash: record.numberHash,
        code_hash: record.codeHash,
        tries_left: record.triesLeft,
        created_at: record.createdAt,
        expires_at: record.expiresAt,
      });
    },

    async find(id) {
      const [row] = await executor.select().from(Codes).where(eq(Codes.id, id)).limit(1);
      if (!row) return null;
      return {
        id: row.id,
        userId: row.user_id,
        numberHash: row.number_hash,
        codeHash: row.code_hash,
        triesLeft: row.tries_left,
        createdAt: row.created_at,
        expiresAt: row.expires_at,
        endedAt: row.ended_at,
      };
    },

    // 条件と書き込みを 1 文にする: 同時の UPDATE は行の鍵で並び、後の物は前の結果で条件を見直す
    async takeTry(id, now) {
      const [row] = await executor
        .update(Codes)
        .set({ tries_left: sql`${Codes.tries_left} - 1` })
        .where(and(live(id, now), gt(Codes.tries_left, 0)))
        .returning({ triesLeft: Codes.tries_left });
      return row?.triesLeft ?? null;
    },

    async use(id, now) {
      const used = await executor.update(Codes).set({ ended_at: now }).where(live(id, now)).returning({ id: Codes.id });
      return used.length > 0;
    },

    async end(id, now) {
      await executor
        .update(Codes)
        .set({ ended_at: now })
        .where(and(eq(Codes.id, id), isNull(Codes.ended_at)));
    },

    async endOlder({ userId, createdAt }, now) {
      await executor
        .update(Codes)
        .set({ ended_at: now })
        .where(and(eq(Codes.user_id, userId), lt(Codes.created_at, createdAt), isNull(Codes.ended_at)));
    },
  };
}

export const phoneCodeStore = createPhoneCodeStore();
