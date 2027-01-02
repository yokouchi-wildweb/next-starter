// src/domains/core/auth/services/server/sessionInvalidation.ts
//
// 全セッションの失効(パスワード変更の後。呼び手 setAccountPassword)。1 つの取引で:
//   1. 境界時刻 users.sessions_invalidated_at を今にする(user の invalidateSessionBoundary)
//      → resolveSessionUser が次の検証で JWT.iat < sessions_invalidated_at を拒む
//   2. 監査 auth.session.invalidated を同じ取引で記録する
// banned / security_locked / withdrawn への遷移は auth の userLifecycle の項目 plugs/userLifecycle/sessionInvalidation.ts が遷移の取引の中で同じ 2 つを行う

import { auditLogger } from "@/domains/core/auditLog/services/server";
// user の集約 userService は読まない: 節目の生成リスト経由で auth ↔ user の値の輪になる(末端のモジュールから読む)
import { invalidateSessionBoundary } from "@/domains/core/user/services/server/sessionBoundary";
import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";

/**
 * 全セッション失効の発火理由 (監査ログ metadata.reason に格納される値)。
 *
 * - password_change: 本人 or 管理者によるパスワード変更
 * - status_ban: status=banned への遷移
 * - status_lock: status=security_locked への遷移 (連続失敗による自動 or 管理者手動)
 * - status_withdrawn: status=withdrawn への遷移 (本人の退会・管理者の論理削除・管理者の状態の変更)
 *
 * 追加する場合は SQL 集計クエリ・admin UI ラベルも同期して更新すること。
 */
export const SESSION_INVALIDATION_REASONS = [
  "password_change",
  "status_ban",
  "status_lock",
  "status_withdrawn",
] as const;

export type SessionInvalidationReason =
  (typeof SESSION_INVALIDATION_REASONS)[number];

export type InvalidateSessionsForUserInput = {
  userId: string;
  reason: SessionInvalidationReason;
};

/** 対象ユーザーの全セッションを失効させる(境界時刻と監査を 1 つの取引で) */
export async function invalidateSessionsForUser({ userId, reason }: InvalidateSessionsForUserInput): Promise<void> {
  await db.transaction(async (raw) => {
    const tx = raw as DbTransaction;
    // 1. DB の境界時刻(users を書くのは user のサービスだけ)
    await invalidateSessionBoundary(userId, tx);

    // 2. 監査
    await auditLogger.record({
      targetType: "user",
      targetId: userId,
      subjectUserId: userId,
      action: "auth.session.invalidated",
      metadata: { reason },
      tx,
    });
  });
}
