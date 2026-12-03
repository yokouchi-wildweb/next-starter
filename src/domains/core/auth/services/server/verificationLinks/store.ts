// src/domains/core/auth/services/server/verificationLinks/store.ts
// 確かめのリンクの表(auth_verification_links)を読み書きするただ 1 か所。値はハッシュだけを書く(平文は送ったメールの中だけ)。
// 使い切りは 1 つの UPDATE … WHERE used_at IS NULL AND expires_at > now … RETURNING(同時に 2 回押しても 1 回だけ通る)

import { and, desc, eq, gt, isNull } from "drizzle-orm";

import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";

import { AuthVerificationLinkTable, type AuthVerificationLinkContext } from "../../../entities/drizzle";
import type { VerificationLinkKind } from "./types";

export type LinkRecord = {
  tokenHash: string;
  kind: VerificationLinkKind;
  email: string;
  userId: string | null;
  context: AuthVerificationLinkContext | null;
  expiresAt: Date;
};

export type ConsumedRecord = { email: string; userId: string | null; context: AuthVerificationLinkContext | null };

/** 表の口(テストは偽物を渡す) */
export type VerificationLinkStore = {
  /** 同じ種類 × 宛先の一番新しいリンクを作った時刻(無ければ null) */
  newestCreatedAt(kind: VerificationLinkKind, email: string, tx?: DbTransaction): Promise<Date | null>;
  /** 同じ種類 × 宛先のまだ使える行を使えなくする(used_at を付ける) */
  voidLive(kind: VerificationLinkKind, email: string, now: Date, tx?: DbTransaction): Promise<void>;
  insert(record: LinkRecord, now: Date, tx?: DbTransaction): Promise<void>;
  /** 送れなかったリンクを消す(送り直しの間を数えないため) */
  remove(tokenHash: string, tx?: DbTransaction): Promise<void>;
  /** 使い切る(種類が合い・未使用・期限内の時だけ印を付けて中身を返す。それ以外は null) */
  consume(tokenHash: string, kind: VerificationLinkKind, now: Date, tx?: DbTransaction): Promise<ConsumedRecord | null>;
};

const executor = (tx?: DbTransaction) => tx ?? db;

export const drizzleVerificationLinkStore: VerificationLinkStore = {
  async newestCreatedAt(kind, email, tx) {
    const [row] = await executor(tx)
      .select({ createdAt: AuthVerificationLinkTable.created_at })
      .from(AuthVerificationLinkTable)
      .where(and(eq(AuthVerificationLinkTable.kind, kind), eq(AuthVerificationLinkTable.email, email)))
      .orderBy(desc(AuthVerificationLinkTable.created_at))
      .limit(1);
    return row?.createdAt ?? null;
  },
  async voidLive(kind, email, now, tx) {
    await executor(tx)
      .update(AuthVerificationLinkTable)
      .set({ used_at: now })
      .where(
        and(
          eq(AuthVerificationLinkTable.kind, kind),
          eq(AuthVerificationLinkTable.email, email),
          isNull(AuthVerificationLinkTable.used_at),
          gt(AuthVerificationLinkTable.expires_at, now),
        ),
      );
  },
  async insert(record, now, tx) {
    await executor(tx).insert(AuthVerificationLinkTable).values({
      token_hash: record.tokenHash,
      kind: record.kind,
      email: record.email,
      user_id: record.userId,
      context: record.context,
      expires_at: record.expiresAt,
      created_at: now,
    });
  },
  async remove(tokenHash, tx) {
    await executor(tx).delete(AuthVerificationLinkTable).where(eq(AuthVerificationLinkTable.token_hash, tokenHash));
  },
  async consume(tokenHash, kind, now, tx) {
    const [row] = await executor(tx)
      .update(AuthVerificationLinkTable)
      .set({ used_at: now })
      .where(
        and(
          eq(AuthVerificationLinkTable.token_hash, tokenHash),
          eq(AuthVerificationLinkTable.kind, kind),
          isNull(AuthVerificationLinkTable.used_at),
          gt(AuthVerificationLinkTable.expires_at, now),
        ),
      )
      .returning({
        email: AuthVerificationLinkTable.email,
        userId: AuthVerificationLinkTable.user_id,
        context: AuthVerificationLinkTable.context,
      });
    return row ?? null;
  },
};
