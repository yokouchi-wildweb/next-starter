// src/domains/core/accountLifecycle/services/server/withdraw.ts

import { withAfterCommit } from "@/lib/drizzle";
import type { User } from "@/domains/core/user/entities";
import { auditLogger } from "@/domains/core/auditLog/services/server";
import { userService } from "@/domains/core/user/services/server/userService";
import { DomainError } from "@/lib/errors";

export type WithdrawResult = {
  user: User;
};

/**
 * ユーザーの退会処理を行う。
 * - ステータスを "withdrawn" に変更
 * - リソースクリーンナップ（ウォレット残高クリア、購入リクエストキャンセル等）
 * - 監査ログを記録（同一トランザクション内）
 *
 * 全部の端末のセッションの失効は節目 statusChanged の auth の項目が同じ TX で行う。この端末の Cookie の削除は API ルートで行う。
 * actor は AsyncLocalStorage 経由で routeFactory から自動注入される。
 */
export async function withdraw(userId: string): Promise<WithdrawResult> {
  const user = await userService.get(userId);

  if (!user) {
    throw new DomainError("ユーザーが見つかりません", { status: 404 });
  }

  if (user.status === "withdrawn") {
    throw new DomainError("すでに退会済みです", { status: 400 });
  }

  if (user.status !== "active") {
    throw new DomainError("退会できるステータスではありません", { status: 400 });
  }

  const beforeStatus = user.status;

  const updatedUser = await withAfterCommit(undefined, async (tx) => {
    // 退会済み・状態の履歴(節目 statusChanged)・節目 cleanup(他ドメインの後片付け)は user の入口
    const updated = await userService.withdrawUser({ userId, fromStatus: beforeStatus, trigger: "self_withdraw", tx });

    await auditLogger.record({
      targetType: "user",
      targetId: userId,
      subjectUserId: userId,
      action: "user.withdrew",
      before: { status: beforeStatus },
      after: { status: "withdrawn" },
      tx,
    });

    return updated;
  });

  return {
    user: updatedUser,
  };
}
