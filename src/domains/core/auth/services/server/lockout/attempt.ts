// src/domains/core/auth/services/server/lockout/attempt.ts
//
// 自前のパスワードの試み 1 回の取引(決まりは ./policy.ts、行の読み書きは ../connections/store.ts)。
// 照らす前に 1 回分を取る: 行の鍵を取って判断し、数とロックを先に書く。同時に何件来ても、線を越えて照らされる物は無い。
//   take → 照らす → 合った = clearAfterSuccess / 違った = 取った時の outcome / 計算が投げた = giveBack

import { auditLogger } from "@/domains/core/auditLog/services/server";

import {
  returnPasswordAttempt,
  takePasswordAttempt,
  writePasswordLockState,
  type PasswordCredentialRow,
} from "../connections/store";
import { decideAttempt, lockoutPolicyOf, type AttemptDecision } from "./policy";

/** 取った 1 回 */
export type TakenAttempt = Extract<AttemptDecision, { kind: "taken" }> & {
  identityId: string;
  /** 取る前の資格の行(ハッシュはこの行の物を照らす) */
  credential: PasswordCredentialRow;
};

/** 1 回分を取る。ロック中は何も書かない。資格の行が無ければ null */
export async function takeLoginAttempt(
  identityId: string,
  role: string,
): Promise<TakenAttempt | Extract<AttemptDecision, { kind: "locked" }> | null> {
  const policy = lockoutPolicyOf(role);
  const result = await takePasswordAttempt(identityId, (state, now) => {
    const decision = decideAttempt(state, policy, now);
    return { decision, next: decision.kind === "taken" ? decision.next : null };
  });
  if (!result) return null;
  const { credential, decision } = result;
  return decision.kind === "taken" ? { ...decision, identityId, credential } : decision;
}

/** パスワードが合った: 数とロックを消す。明けた一時のロックがあれば自動の解除を監査に残す */
export async function clearAfterSuccess({ identityId, credential }: TakenAttempt, userId: string): Promise<void> {
  await writePasswordLockState(identityId, { failedLoginCount: 0, lockedUntil: null, lastFailedLoginAt: null });
  if (!credential.locked_until) return;
  await auditLogger.record({
    targetType: "user",
    targetId: userId,
    subjectUserId: userId,
    action: "auth.account.unlocked_auto",
    before: { lockedUntil: credential.locked_until.toISOString(), failedLoginCount: credential.failed_login_count },
    after: { lockedUntil: null, failedLoginCount: 0 },
    bestEffort: true,
  });
}

/** 一時のロックを監査に残す */
export async function recordShortLock({ countBefore, next }: TakenAttempt, userId: string): Promise<void> {
  await auditLogger.record({
    targetType: "user",
    targetId: userId,
    subjectUserId: userId,
    action: "auth.account.locked_short",
    before: { failedLoginCount: countBefore },
    after: { failedLoginCount: next.failedLoginCount, lockedUntil: next.lockedUntil?.toISOString() ?? null },
    bestEffort: true,
  });
}

/** 照らす計算が投げた: 取った 1 回を戻す(正しいパスワードの人を誤りと数えない)。戻せなくても元のエラーを隠さない */
export async function giveBackAttempt({ identityId, credential, next }: TakenAttempt): Promise<void> {
  try {
    await returnPasswordAttempt(identityId, { writtenLock: next.lockedUntil, previousLock: credential.locked_until });
  } catch (error) {
    console.warn("[lockout] failed to give the attempt back:", error instanceof Error ? error.name : "unknown");
  }
}
