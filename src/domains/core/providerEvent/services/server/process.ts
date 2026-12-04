// src/domains/core/providerEvent/services/server/process.ts
// 受け取りの記録 1 行を処理する形(D61 (4))。受け口と後で流す側(./replay.ts)が同じこれを使う。
// 1 行 = 1 つの取引(ふつうの取引。処理が外への副作用を送り箱に積むなら、積む側が門番で確かめて押す。送り箱は閉じうる機能 outbox):
//   行を押さえる(未処理だけ、FOR UPDATE SKIP LOCKED: 受け口と後で流す側が同じ行を 2 度処理しない)→ 処理 → 処理済みの印(同じ取引)
// - 処理が投げたら取引ごと戻り、取引の外で失敗を数える(attempt_count・last_error)。上限(RECEIPT_MAX_ATTEMPTS)に達した時に 1 度だけ隔離を記録する
// 部品は deps で受ける(本物 = ./index.ts、試しは偽物)

import type { DbTransaction } from "@/lib/crud/server";

import type { PendingReceipt } from "../../types";

/** 1 行の処理の答え: processed = 処理した / skipped = 処理済み・ほかが押さえている / failed = 処理が投げた(未処理のまま、error に元) */
export type ProcessReceiptOutcome =
  | { status: "processed" }
  | { status: "skipped" }
  | { status: "failed"; error: unknown; attempts: number; quarantined: boolean };

export type ProcessReceiptDeps = {
  runInTx<T>(fn: (tx: DbTransaction) => Promise<T>): Promise<T>;
  claimUnprocessed(id: string, tx: DbTransaction): Promise<PendingReceipt | null>;
  markProcessed(id: string, tx: DbTransaction): Promise<void>;
  recordFailure(id: string, error: unknown): Promise<number>;
  maxAttempts: number;
};

export function createProcessReceipt(deps: ProcessReceiptDeps) {
  /** 記録 1 行を process で処理する(投げない: 失敗は数えて failed) */
  return async function processReceipt(
    receiptId: string,
    process: (receipt: PendingReceipt, tx: DbTransaction) => Promise<void>,
  ): Promise<ProcessReceiptOutcome> {
    try {
      return await deps.runInTx(async (tx) => {
        const receipt = await deps.claimUnprocessed(receiptId, tx);
        if (!receipt) return { status: "skipped" } as const;
        await process(receipt, tx);
        await deps.markProcessed(receipt.id, tx);
        return { status: "processed" } as const;
      });
    } catch (error) {
      const attempts = await deps.recordFailure(receiptId, error);
      const quarantined = attempts >= deps.maxAttempts;
      if (attempts === deps.maxAttempts) {
        console.error(`[providerEvent] 受け取り ${receiptId} は失敗が上限 ${deps.maxAttempts} 回に達したので隔離した(後で流さない)`, error);
      } else {
        console.error(`[providerEvent] 受け取り ${receiptId} の処理に失敗(${attempts} 回目)`, error);
      }
      return { status: "failed", error, attempts, quarantined };
    }
  };
}
