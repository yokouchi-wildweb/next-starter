// src/lib/drizzle/afterCommit.ts
// 確定の後の待ち行列(1 つ。D250): 一番外の取引を開く所(index.ts の withAfterCommit)が範囲を開き、その中で積んだ処理を
// 一番外の確定の後に順に走らせる(失敗は記録して続ける)。取引が戻れば(投げれば)捨てる。
// drizzle に確定の後の呼び口が無いので、範囲を AsyncLocalStorage で持つ。積む側: crud の片付け・場面の afterCommit の段・userLifecycle
// savepoint(runInSavepoint): 中で積んだ物は成功で外の範囲へ移し、投げれば捨てる(戻った書き込みに基づく処理を走らせない)

import { AsyncLocalStorage } from "node:async_hooks";

/** 確定の後に走らせる処理 1 つ(label = 失敗の記録に出す名前) */
export type AfterCommitTask = { label: string; run: () => Promise<void> };

type AfterCommitScope = { queue: AfterCommitTask[] };

const scopeStore = new AsyncLocalStorage<AfterCommitScope>();

/** 今、確定の後の待ち行列の範囲の中か */
export function afterCommitScopeActive(): boolean {
  return scopeStore.getStore() !== undefined;
}

/** 確定の後の処理を今の範囲に積む。範囲の外は投げる(黙って失わない: 一番外の取引を withAfterCommit で開く) */
export function queueAfterCommit(task: AfterCommitTask): void {
  const scope = scopeStore.getStore();
  if (!scope) {
    throw new Error(
      `afterCommit: 確定の後の待ち行列の範囲の外で積もうとした(${task.label})。一番外の取引を withAfterCommit(@/lib/drizzle)で開く`,
    );
  }
  scope.queue.push(task);
}

async function runQueue(queue: readonly AfterCommitTask[]): Promise<void> {
  for (const task of queue) {
    try {
      await task.run();
    } catch (error) {
      console.error(`[afterCommit] failed: ${task.label}`, error);
    }
  }
}

/**
 * 新しい範囲で open(一番外の取引)を走らせ、確定(open が返った)の後に積んだ物を範囲の外で走らせる。
 * open が投げれば積んだ物は捨てて投げ直す。確定の後の処理から開いた取引は別の一番外になる
 */
export async function runInAfterCommitScope<T>(open: () => Promise<T>): Promise<T> {
  const scope: AfterCommitScope = { queue: [] };
  const result = await scopeStore.run(scope, open);
  await scopeStore.exit(() => runQueue(scope.queue));
  return result;
}

/** savepoint を開ける相手(取引の tx: transaction の入れ子 = savepoint) */
type SavepointOpener<Tx> = { transaction: <R>(fn: (savepoint: Tx) => Promise<R>) => Promise<R> };

/**
 * savepoint(tx.transaction の入れ子)の中で fn を走らせる。投げればこの中の書き込みだけが戻り、中で積んだ確定の後の処理も捨てる。
 * 成功すれば中で積んだ物を外の範囲へ移す(範囲の外なら中で積むと投げる)
 */
export async function runInSavepoint<Tx, T>(tx: SavepointOpener<Tx>, fn: (savepoint: Tx) => Promise<T>): Promise<T> {
  const parent = scopeStore.getStore();
  if (!parent) return tx.transaction(fn);
  const child: AfterCommitScope = { queue: [] };
  const result = await scopeStore.run(child, () => tx.transaction(fn));
  parent.queue.push(...child.queue);
  return result;
}
