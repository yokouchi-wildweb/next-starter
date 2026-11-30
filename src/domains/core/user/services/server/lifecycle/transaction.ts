// src/domains/core/user/services/server/lifecycle/transaction.ts
// 節目の afterCommit の段の順番待ち: 一番外の TX を開く所が withUserLifecycleTransaction を使い、その中の
// runUserLifecycle が afterCommit を積む。一番外のコミットの後に順に走らせ(tx なし、失敗は記録して続ける)、ロールバックなら捨てる。
// drizzle にコミットの後の呼び口が無いので、TX の持ち主の範囲を AsyncLocalStorage で持つ

import { AsyncLocalStorage } from "node:async_hooks";

import { provideCrudAfterCommit, type DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";

type AfterCommitTask = { label: string; run: () => Promise<void> };

type LifecycleScope = { queue: AfterCommitTask[] };

const scopeStore = new AsyncLocalStorage<LifecycleScope>();

/** 今の範囲(一番外の TX の順番待ち)。範囲の外なら null */
export function currentLifecycleScope(): LifecycleScope | null {
  return scopeStore.getStore() ?? null;
}

/** コミットの後の処理を今の範囲に積む。範囲の外は投げる(黙って失わない) */
export function queueAfterCommit(task: AfterCommitTask): void {
  const scope = currentLifecycleScope();
  if (!scope) {
    throw new Error(
      "userLifecycle: the transaction was not opened with withUserLifecycleTransaction (afterCommit work would be lost). Open the outermost transaction with withUserLifecycleTransaction.",
    );
  }
  scope.queue.push(task);
}

async function runQueue(queue: readonly AfterCommitTask[]): Promise<void> {
  for (const task of queue) {
    try {
      await task.run();
    } catch (error) {
      console.error(`[userLifecycle] afterCommit failed: ${task.label}`, error);
    }
  }
}

/**
 * 節目を走らせる TX を開く(tx を渡さない = 一番外: TX を開き、コミットの後に積まれた afterCommit を走らせる)。
 * tx を渡す = 外の withUserLifecycleTransaction の中にいること(その範囲に加わり、afterCommit は一番外のコミットを待つ)。
 * 範囲の外の tx は投げる
 */
export async function withUserLifecycleTransaction<T>(
  tx: DbTransaction | undefined,
  handler: (tx: DbTransaction) => Promise<T>,
): Promise<T> {
  if (tx) {
    if (!currentLifecycleScope()) {
      throw new Error(
        "userLifecycle: a transaction was passed in but its outermost transaction was not opened with withUserLifecycleTransaction.",
      );
    }
    return handler(tx);
  }
  const scope: LifecycleScope = { queue: [] };
  // ロールバック(投げた)なら積んだ物は捨てる: runQueue に届かない。
  // TX の中で tx を渡した crud の書き込みのファイルの片付け(storage binding の afterCommit)も同じ順番待ちに積む
  const result = await scopeStore.run(scope, () =>
    provideCrudAfterCommit(
      (task) => scope.queue.push({ label: "crud storage cleanup", run: task }),
      () => db.transaction((innerTx) => handler(innerTx as DbTransaction)),
    ),
  );
  // コミットの後は範囲の外で走らせる(afterCommit から新しい節目を開いても、別の一番外の TX になる)
  await scopeStore.exit(() => runQueue(scope.queue));
  return result;
}
