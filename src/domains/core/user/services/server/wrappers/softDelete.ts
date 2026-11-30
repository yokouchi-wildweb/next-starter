// src/domains/core/user/services/server/wrappers/softDelete.ts

import { auditLogger } from "@/domains/core/auditLog/services/server";
import { DomainError } from "@/lib/errors";
import { withUserLifecycleTransaction } from "@/domains/core/user/services/server/lifecycle";
import { withdrawUser } from "@/domains/core/user/services/server/withdrawUser";
import { userBase } from "../userBase";

export type SoftDeleteInput = {
  userId: string;
  reason?: string;
};

/**
 * ユーザーを論理削除し、クリーンナップ処理を実行する。
 * - 論理削除・クリーンナップ・監査ログを同一トランザクション内で実行
 * - 必須クリーンナップが失敗した場合は監査ログ含めて全体がロールバック
 *
 * actor は AsyncLocalStorage 経由で routeFactory から自動注入される。
 */
export async function softDelete(input: SoftDeleteInput): Promise<void> {
  const { userId, reason } = input;

  const currentUser = await userBase.get(userId);
  if (!currentUser) {
    throw new DomainError("ユーザーが見つかりません", { status: 404 });
  }

  if (currentUser.deletedAt) {
    throw new DomainError("このユーザーは既に削除されています", { status: 400 });
  }

  await withUserLifecycleTransaction(undefined, async (tx) => {
    await userBase.delete(userId, tx);
    // 退会済み・状態の履歴(節目 statusChanged)・節目 cleanup。
    // すでに withdrawn だった場合（本人退会後の管理者削除等）は履歴と statusChanged が no-op
    await withdrawUser({ userId, fromStatus: currentUser.status, trigger: "admin_soft_delete", tx });

    await auditLogger.record({
      targetType: "user",
      targetId: userId,
      subjectUserId: userId,
      action: "user.soft_deleted",
      before: { status: currentUser.status, deletedAt: null },
      after: { status: currentUser.status, deletedAt: new Date().toISOString() },
      reason: reason ?? null,
      tx,
    });
  });
}
