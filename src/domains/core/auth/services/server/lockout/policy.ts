// src/domains/core/auth/services/server/lockout/policy.ts
//
// 自前のパスワードのロックの決まり(純粋な判断。DB も時計も読まない)。値は authConfig.authLockout(ロールの区分ごと)。
// 行の読み書きは ./attempt.ts、永久のロックの状態の遷移は user の userService.lockForSecurity

import { authConfig, type AuthLockoutPolicy } from "@/domains/core/auth/config";
import { getRoleCategory } from "@/domains/core/user/constants";
import { formatDateJa } from "@/utils/date";

/** 資格の行が持つロックの状態 */
export type LockoutState = { failedLoginCount: number; lockedUntil: Date | null; lastFailedLoginAt: Date | null };

/** この 1 回が誤りだった時の結果 */
export type FailureOutcome = "counted" | "short_locked" | "permanent_locked";

/** 試み 1 回の判断 */
export type AttemptDecision =
  | { kind: "locked"; lockedUntil: Date }
  | {
      kind: "taken";
      /** 数え始めの数(時間窓を過ぎていれば 0) */
      countBefore: number;
      /** この 1 回を数えた後の、資格の行に書く状態 */
      next: LockoutState & { lastFailedLoginAt: Date };
      outcome: FailureOutcome;
    };

/** ロールの決まり。知らないロールは管理者の値(厳しい側) */
export function lockoutPolicyOf(role: string): AuthLockoutPolicy {
  return getRoleCategory(role) === "user" ? authConfig.authLockout.user : authConfig.authLockout.admin;
}

/** 一時のロックの長さ(秒)。count = 今の 1 回を足した数。並びの最後を繰り返す */
function lockSecondsAt(count: number, { shortLockThreshold, shortLockDurationsSeconds: lengths }: AuthLockoutPolicy): number {
  return lengths[Math.min(Math.max(count - shortLockThreshold, 0), lengths.length - 1)];
}

/**
 * パスワードを照らす前の 1 回の判断。
 * - ロック中 = 断る(数えない・延ばさない)
 * - ほか = 1 回を先に数える。線に届いたらロックの期限もここで決める(照らしている間に来た試みを断るため)。
 *   永久の線でも期限を持つ: 照らした結果が誤りと分かるまでの、ほかの試みの止め
 */
export function decideAttempt(state: LockoutState, policy: AuthLockoutPolicy, now: Date): AttemptDecision {
  if (state.lockedUntil && state.lockedUntil.getTime() > now.getTime()) {
    return { kind: "locked", lockedUntil: state.lockedUntil };
  }
  const inWindow =
    state.lastFailedLoginAt !== null && now.getTime() - state.lastFailedLoginAt.getTime() < policy.countResetWindowSeconds * 1000;
  const countBefore = inWindow ? state.failedLoginCount : 0;
  const count = countBefore + 1;

  const permanent = policy.permanentLockThreshold != null && count >= policy.permanentLockThreshold;
  const locks = permanent || count >= policy.shortLockThreshold;
  return {
    kind: "taken",
    countBefore,
    next: {
      failedLoginCount: count,
      lockedUntil: locks ? new Date(now.getTime() + lockSecondsAt(count, policy) * 1000) : null,
      lastFailedLoginAt: now,
    },
    outcome: permanent ? "permanent_locked" : locks ? "short_locked" : "counted",
  };
}

/** 一時のロック中の文(管理者のログインが出す。利用者の画面は authConfig.login.texts)。時刻は日本時間 */
export function formatShortLockMessage(lockedUntil: Date): string {
  const time = formatDateJa(lockedUntil, { format: "HH:mm" });
  return `アカウントが一時的にロックされています。${time} 以降に再試行してください。`;
}

/** 永久のロック中の文(管理者のログインが出す) */
export const PERMANENT_LOCK_MESSAGE =
  "セキュリティ上の理由でアカウントがロックされています。サポートまでご連絡ください。";
