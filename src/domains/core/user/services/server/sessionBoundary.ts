// src/domains/core/user/services/server/sessionBoundary.ts
//
// セッション失効の境界時刻 users.sessions_invalidated_at を書く user の入口(auth の invalidateSessionsForUser と userLifecycle の項目 sessionInvalidation が呼ぶ)。
// これより前に発行された JWT は次の検証で無効になる(auth の session/invalidationBoundary)。
// 提供元の側のログインの失効(口 auth の revokeSessions)と監査は auth の仕事なのでここではしない

import { eq } from "drizzle-orm";

import { UserTable } from "@/domains/core/user/entities/drizzle";
import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";

import { userBase } from "./userBase";

/** 境界時刻を今にし、書いた時刻を返す(tx を渡せばその中で書く) */
export async function invalidateSessionBoundary(userId: string, tx?: DbTransaction): Promise<Date> {
  const now = new Date();
  await (tx ?? db).update(UserTable).set({ sessionsInvalidatedAt: now, updatedAt: now }).where(eq(UserTable.id, userId));
  userBase.invalidateRequestMemo();
  return now;
}
