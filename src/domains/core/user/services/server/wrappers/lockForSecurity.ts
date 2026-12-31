// src/domains/core/user/services/server/wrappers/lockForSecurity.ts

import { and, eq } from "drizzle-orm";

import { auditLogger } from "@/domains/core/auditLog/services/server";
import { UserTable } from "@/domains/core/user/entities/drizzle";
import { recordStatusTransition } from "@/domains/core/user/services/server/statusHistory";
import type { UserStatus } from "@/domains/core/user/types";
import { db, withAfterCommit } from "@/lib/drizzle";

import { userBase } from "../userBase";

export type LockForSecurityInput = {
  userId: string;
  /** 呼び手が読んだ今の状態。書く時に違っていれば何もしない(間に入った BAN などを上書きしない) */
  fromStatus: UserStatus;
  /** 監査に残すログインの失敗の数(数えるのは auth) */
  failedLoginCount: { before: number; after: number };
};

/**
 * 続けてのログインの失敗で users.status を security_locked に移す(いつ移すかは auth の決まり authConfig.authLockout。解くのは管理者)。
 * 移した時だけ true。同時に呼ばれても移すのは 1 回で、履歴・節目 statusChanged・監査も 1 回。
 * ロックを先に確定させる: 履歴と節目(別の取引)・監査の失敗でロックを戻さない
 */
export async function lockForSecurity({ userId, fromStatus, failedLoginCount }: LockForSecurityInput): Promise<boolean> {
  if (fromStatus === "security_locked") return false;
  const moved = await db
    .update(UserTable)
    .set({ status: "security_locked", updatedAt: new Date() })
    .where(and(eq(UserTable.id, userId), eq(UserTable.status, fromStatus)))
    .returning({ id: UserTable.id });
  userBase.invalidateRequestMemo();
  if (moved.length === 0) return false;

  try {
    await withAfterCommit(undefined, (tx) =>
      recordStatusTransition({ userId, fromStatus, toStatus: "security_locked", trigger: "security_lockout", tx }),
    );
  } catch (error) {
    console.error("[lockForSecurity] ステータス遷移履歴の記録に失敗しました", error);
  }

  await auditLogger.record({
    targetType: "user",
    targetId: userId,
    subjectUserId: userId,
    action: "auth.account.locked_permanent",
    before: { status: fromStatus, failedLoginCount: failedLoginCount.before },
    after: { status: "security_locked", failedLoginCount: failedLoginCount.after },
    bestEffort: true,
  });
  return true;
}
