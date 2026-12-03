// src/domains/core/user/services/server/wrappers/lockoutPolicy.ts

import { eq } from "drizzle-orm";

import { userConfig } from "@/domains/user/config";
import { UserTable } from "@/domains/core/user/entities/drizzle";
import { auditLogger } from "@/domains/core/auditLog/services/server";
import { withUserLifecycleTransaction } from "@/domains/core/user/services/server/lifecycle";
import { recordStatusTransition } from "@/domains/core/user/services/server/statusHistory";
import { db } from "@/lib/drizzle";
import type { User } from "@/domains/core/user/entities";
import { userBase } from "../userBase";

/**
 * アカウントロックアウトの方針実装。
 *
 * 2 段階防御:
 * - 短期: 自前のパスワードの資格(auth_password_credentials、auth が持つ)のロックの期限 (時間経過で自動解除)
 * - 永続: users.status を security_locked に遷移 (管理者解除のみ)
 * 数え(失敗の数・最後の失敗・一時のロックの期限)は資格の行が持ち、auth が読んで渡し・結果を書く(D97)。ここは決まりと状態の遷移だけ
 *
 * 詳細仕様: src/domains/core/user/config.ts の authLockout
 */

/** ロック状態の判定結果 */
export type LockState =
  | { kind: "unlocked" }
  | { kind: "short_locked"; lockedUntil: Date }
  | { kind: "permanent_locked" };

/**
 * ユーザーの現在のロック状態を判定する (純粋関数、DB 参照なし)。
 *
 * - status === "security_locked" → 永続ロック
 * - locked_until が未来 → 短期ロック中
 * - locked_until が過去 / null → 解除済み (時間経過で実質解除されている)
 */
export function checkLockState(
  user: Pick<User, "status"> & { lockedUntil: Date | null },
): LockState {
  if (user.status === "security_locked") {
    return { kind: "permanent_locked" };
  }
  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    return { kind: "short_locked", lockedUntil: user.lockedUntil };
  }
  return { kind: "unlocked" };
}

/** ログイン失敗を記録した結果 */
export type FailedLoginOutcome =
  | { kind: "counted"; failedLoginCount: number }
  | { kind: "short_locked"; failedLoginCount: number; lockedUntil: Date }
  | { kind: "permanent_locked"; failedLoginCount: number };

/** 失敗を数える元(状態は users、数えは資格の行の値) */
export type FailedLoginInput = Pick<User, "id" | "status"> & { failedLoginCount: number; lastFailedLoginAt: Date | null };

/**
 * ログイン失敗を数え、必要に応じてロックを発動する(数えの結果は呼び手 auth が資格の行に書く)。
 *
 * - 直近失敗から countResetWindowSeconds 秒以上経過していれば、累積を 0 にしてから ++
 * - newCount >= permanentLockThreshold → status を security_locked に遷移
 * - newCount >= shortLockThreshold → ロックの期限 now + shortLockDurationSeconds 秒先を返す
 * - 上記いずれでもなければ数だけ返す
 *
 * 短期ロック中の試行で本関数は呼ばれない想定 (呼び出し側で checkLockState で弾く)。
 * 監査ログ (locked_short / locked_permanent) は best-effort で記録する。
 */
export async function recordFailedLogin(user: FailedLoginInput): Promise<FailedLoginOutcome> {
  const now = new Date();
  const resetWindowMs = userConfig.authLockout.countResetWindowSeconds * 1000;

  const baseCount =
    user.lastFailedLoginAt &&
    now.getTime() - user.lastFailedLoginAt.getTime() < resetWindowMs
      ? user.failedLoginCount
      : 0;
  const newCount = baseCount + 1;

  if (newCount >= userConfig.authLockout.permanentLockThreshold) {
    await db
      .update(UserTable)
      .set({ status: "security_locked", updatedAt: now })
      .where(eq(UserTable.id, user.id));
    userBase.invalidateRequestMemo();

    // ログイン失敗応答を壊さないよう、監査ログ同様 best-effort で記録する。
    // ロックは上で確定させる(状態の履歴・節目 statusChanged の失敗でロックを戻さない)ので、履歴と節目は別の節目の TX
    try {
      await withUserLifecycleTransaction(undefined, (tx) =>
        recordStatusTransition({
          userId: user.id,
          fromStatus: user.status,
          toStatus: "security_locked",
          trigger: "security_lockout",
          tx,
        }),
      );
    } catch (error) {
      console.error("[lockoutPolicy] ステータス遷移履歴の記録に失敗しました", error);
    }

    await auditLogger.record({
      targetType: "user",
      targetId: user.id,
      subjectUserId: user.id,
      action: "auth.account.locked_permanent",
      before: { status: user.status, failedLoginCount: baseCount },
      after: { status: "security_locked", failedLoginCount: newCount },
      bestEffort: true,
    });

    return { kind: "permanent_locked", failedLoginCount: newCount };
  }

  if (newCount >= userConfig.authLockout.shortLockThreshold) {
    const lockedUntil = new Date(
      now.getTime() + userConfig.authLockout.shortLockDurationSeconds * 1000,
    );

    await auditLogger.record({
      targetType: "user",
      targetId: user.id,
      subjectUserId: user.id,
      action: "auth.account.locked_short",
      before: { failedLoginCount: baseCount },
      after: {
        failedLoginCount: newCount,
        lockedUntil: lockedUntil.toISOString(),
      },
      bestEffort: true,
    });

    return { kind: "short_locked", failedLoginCount: newCount, lockedUntil };
  }

  return { kind: "counted", failedLoginCount: newCount };
}

/** 短期ロック中の認証失敗で表示するエラーメッセージ */
export function formatShortLockMessage(lockedUntil: Date): string {
  const time = lockedUntil.toLocaleTimeString("ja-JP", {
    hour: "2-digit",
    minute: "2-digit",
  });
  return `アカウントが一時的にロックされています。${time} 以降に再試行してください。`;
}

/** 永続ロック中の認証失敗で表示するエラーメッセージ */
export const PERMANENT_LOCK_MESSAGE =
  "セキュリティ上の理由でアカウントがロックされています。サポートまでご連絡ください。";
