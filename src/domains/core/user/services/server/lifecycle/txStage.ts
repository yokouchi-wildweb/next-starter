// src/domains/core/user/services/server/lifecycle/txStage.ts
// 節目の tx の段の印(D58 (4)): 走らせ手(./runLifecycleItems.ts)が項目の tx の段を印の範囲(AsyncLocalStorage)で走らせる。
// 提供元の口を得る所(auth の authPort の getAuthOperations)が印の中で呼ばれたら投げる = tx の段で提供元を呼ばない(外への副作用は送り箱に積む)。
// 循環を作らないため、読み手はこの末端のファイルを直に import する(節目の一覧の生成物を読まない)

import { AsyncLocalStorage } from "node:async_hooks";

const txStageStore = new AsyncLocalStorage<{ label: string }>();

/** 項目の tx の段を印の中で走らせる(label = "<ドメイン>/<項目>.<節目>") */
export function runInLifecycleTxStage<T>(label: string, fn: () => Promise<T>): Promise<T> {
  return txStageStore.run({ label }, fn);
}

/** いま節目の tx の段の中なら、その項目の label。外なら null(afterCommit の段・ふつうの処理) */
export function currentLifecycleTxStage(): string | null {
  return txStageStore.getStore()?.label ?? null;
}

/** 節目の tx の段で提供元の口を得ようとした誤り(プログラムの誤り: 外への副作用は enqueueOutbox(tx, …) で積む) */
export class ProviderCallInLifecycleTxError extends Error {
  constructor(label: string) {
    super(
      `userLifecycle: 節目の tx の段(${label})で提供元の口(getAuthOperations)を呼んだ。` +
        "tx の段では提供元を呼ばず、外への副作用は送り箱に積む(enqueueOutbox(tx, …)、札 items/domains/user.md lifecycle_items)",
    );
    this.name = "ProviderCallInLifecycleTxError";
  }
}
