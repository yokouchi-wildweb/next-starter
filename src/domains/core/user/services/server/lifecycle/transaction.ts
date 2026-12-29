// src/domains/core/user/services/server/lifecycle/transaction.ts
// 節目の afterCommit の段の順番待ち: 一番外の TX を開く所が withUserLifecycleTransaction を使い、その中の
// runUserLifecycle が afterCommit を積む。待ち行列は lib の 1 つ(@/lib/drizzle の withAfterCommit・queueAfterCommit):
// 一番外のコミットの後に順に走らせ(tx なし、失敗は記録して続ける)、ロールバックなら捨てる。
// TX の中で tx を渡した crud の書き込みのファイルの片付け(storage binding の afterCommit)も同じ待ち行列に積まれる
import { queueAfterCommit as queueLibAfterCommit, withAfterCommit, afterCommitScopeActive, type AfterCommitTask } from "@/lib/drizzle";
import type { DbTransaction } from "@/lib/crud/server";

/** コミットの後の処理を今の範囲に積む。範囲の外は投げる(黙って失わない) */
export function queueAfterCommit(task: AfterCommitTask): void {
  if (!afterCommitScopeActive()) {
    throw new Error(
      "userLifecycle: the transaction was not opened with withUserLifecycleTransaction (afterCommit work would be lost). Open the outermost transaction with withUserLifecycleTransaction.",
    );
  }
  queueLibAfterCommit(task);
}

/**
 * 節目を走らせる TX を開く(tx を渡さない = 一番外: TX を開き、コミットの後に積まれた afterCommit を走らせる)。
 * tx を渡す = 外の withUserLifecycleTransaction(か withAfterCommit)の中にいること(その範囲に加わり、afterCommit は一番外のコミットを待つ)。
 * 範囲の外の tx は投げる
 */
export async function withUserLifecycleTransaction<T>(
  tx: DbTransaction | undefined,
  handler: (tx: DbTransaction) => Promise<T>,
): Promise<T> {
  if (tx && !afterCommitScopeActive()) {
    throw new Error(
      "userLifecycle: a transaction was passed in but its outermost transaction was not opened with withUserLifecycleTransaction.",
    );
  }
  return withAfterCommit(tx, handler);
}
