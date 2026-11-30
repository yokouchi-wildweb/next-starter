// src/lib/crud/storageIntegration/afterCommitSink.ts
// 呼び手が tx を渡した書き込みの「commit 後の片付け」を呼び手へ渡す口。
// 一番外の TX を開いた呼び手が provideCrudAfterCommit(sink, fn) で囲むと、その中で tx を渡された操作の
// binding.afterCommit(cleanups) が sink に積まれる(呼び手が自分の commit の後に走らせる)。囲まなければ今どおり片付けない(掃除 cron)

import { AsyncLocalStorage } from "node:async_hooks";

/** commit の後に走らせる片付け 1 つ(投げてよい: 走らせる側が記録して続ける) */
export type CrudAfterCommitTask = () => Promise<void>;

export type CrudAfterCommitSink = (task: CrudAfterCommitTask) => void;

const sinkStore = new AsyncLocalStorage<CrudAfterCommitSink>();

/** fn の中で tx を渡された crud の書き込みの片付けを sink に渡す(入れ子は内側の sink が勝つ) */
export function provideCrudAfterCommit<T>(sink: CrudAfterCommitSink, fn: () => Promise<T>): Promise<T> {
  return sinkStore.run(sink, fn);
}

/** 今の sink(無ければ null) */
export function currentCrudAfterCommitSink(): CrudAfterCommitSink | null {
  return sinkStore.getStore() ?? null;
}
