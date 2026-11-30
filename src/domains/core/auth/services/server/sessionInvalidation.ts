// src/domains/core/auth/services/server/sessionInvalidation.ts

import { auditLogger } from "@/domains/core/auditLog/services/server";
// user の集約 userService は読まない: 節目の生成リスト経由で auth ↔ user の値の輪になる(末端のモジュールから読む)
import { invalidateSessionBoundary } from "@/domains/core/user/services/server/sessionBoundary";

import { getAuthOperations } from "./authPort";

/**
 * 全セッション失効の発火理由 (監査ログ metadata.reason に格納される値)。
 *
 * - password_change: 本人 or 管理者によるパスワード変更
 * - status_ban: status=banned への遷移
 * - status_lock: status=security_locked への遷移 (連続失敗による自動 or 管理者手動)
 *
 * 追加する場合は SQL 集計クエリ・admin UI ラベルも同期して更新すること。
 */
export const SESSION_INVALIDATION_REASONS = [
  "password_change",
  "status_ban",
  "status_lock",
] as const;

export type SessionInvalidationReason =
  (typeof SESSION_INVALIDATION_REASONS)[number];

export type InvalidateSessionsForUserInput = {
  userId: string;
  /** 提供元の側のログインの失効(口 auth の revokeSessions)用の UID。null/undefined ならスキップ */
  providerUid: string | null | undefined;
  reason: SessionInvalidationReason;
};

/**
 * 対象ユーザーの全セッションを失効させる。
 *
 * 動作:
 * 1. users.sessions_invalidated_at を now() に更新(user の invalidateSessionBoundary)
 *    → resolveSessionUser が次回検証時に JWT.iat < sessions_invalidated_at で null を返す
 * 2. 提供元の側のログインを失効 (口 auth の revokeSessions。Firebase = リフレッシュトークンの revoke、best-effort)
 *    → Firebase Storage 等の直接アクセスも遮断
 * 3. 監査ログ auth.session.invalidated を bestEffort で記録
 *
 * 呼び出し元: パスワード変更 (update wrapper)。
 * status=banned,security_locked への遷移は auth の userLifecycle の項目 plugs/userLifecycle/sessionInvalidation.ts が
 * 同じ 2 段を節目に分けて行う(1 を遷移の TX の中、2・3 = completeSessionInvalidation をコミットの後)。
 */
export async function invalidateSessionsForUser(input: InvalidateSessionsForUserInput): Promise<void> {
  // 1. DB の境界時刻を更新(users を書くのは user のサービスだけ)
  await invalidateSessionBoundary(input.userId);
  await completeSessionInvalidation(input);
}

/**
 * 境界時刻を書いた後の残り: 2. 提供元の側のログインの失効 (best-effort) と 3. 監査ログ。
 * 境界時刻を TX の中で書いた呼び手(userLifecycle の項目)は、コミットの後にこれだけを呼ぶ
 */
export async function completeSessionInvalidation({
  userId,
  providerUid,
  reason,
}: InvalidateSessionsForUserInput): Promise<void> {
  // 2. 提供元の側のログインの失効 (best-effort)
  if (providerUid) {
    try {
      await getAuthOperations().revokeSessions(providerUid);
    } catch (error) {
      // Firebase revoke 失敗は warn のみ。我々の JWT は (1) で失効済みなので
      // 認証フローの観点では十分に守られている。
      console.warn(
        "[sessionInvalidation] failed to revoke Firebase tokens",
        { userId, providerUid, reason },
        error,
      );
    }
  }

  // 3. 監査ログ
  await auditLogger.record({
    targetType: "user",
    targetId: userId,
    subjectUserId: userId,
    action: "auth.session.invalidated",
    metadata: { reason },
    bestEffort: true,
  });
}
