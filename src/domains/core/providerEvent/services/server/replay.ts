// src/domains/core/providerEvent/services/server/replay.ts
// 未処理の受け取りの記録を後で流し直す(D61 (4): 厳しい段で記録だけした行・処理に失敗した行)。cron provider-event-replay だけが呼ぶ。
// - 対象 = 増設点 providerEventProcessors の項目の prefix で始まる provider の行だけ(項目の無い決済 "payment:" は流さない)
// - 受けて REPLAY_MIN_AGE_MS より前の行を古い順に(受け口がいま処理中の行と取り合わない。取り合っても行の押さえで 2 度は処理しない)
// - 失敗が上限の行は拾わない(隔離)。1 行の失敗は数えて次へ、同じ実行の中では拾い直さない
// - 時間の予算の内(runBudgetedBatches + createDeadline、@/lib/cron)。何度流しても同じ(処理済みの印は処理と同じ取引)
// 部品は deps で受ける(本物 = ./index.ts、試しは偽物)

import { createDeadline, runBudgetedBatches, type RunBudgetedBatchesResult } from "@/lib/cron";

import type { PendingReceipt, ProviderEventProcessor } from "../../types";
import type { ProcessReceiptOutcome } from "./process";

/** 受けてからこの時間が過ぎた行だけを流す */
export const REPLAY_MIN_AGE_MS = 60_000;
const PAGE_SIZE = 50;

export type ProviderEventReplayResult = RunBudgetedBatchesResult & {
  outcomes: Record<ProcessReceiptOutcome["status"], number>;
  /** 項目の頭の無い行(並びの後で項目が閉じた等)。処理せず残す */
  unhandled: number;
};

export type ReplayDeps = {
  /** 開いたドメインの項目(遅れて読む) */
  processors(): Promise<readonly ProviderEventProcessor[]>;
  listUnprocessed(input: { prefixes: readonly string[]; receivedBefore: Date; maxAttempts: number; limit: number }): Promise<PendingReceipt[]>;
  processReceipt(receiptId: string, process: ProviderEventProcessor["process"]): Promise<ProcessReceiptOutcome>;
  maxAttempts: number;
  now?: () => Date;
};

/** 項目の頭が重なっていないか(重なれば投げる: どちらが受け持つか決まらない) */
export function assertDistinctPrefixes(processors: readonly ProviderEventProcessor[]): void {
  for (const a of processors) {
    for (const b of processors) {
      if (a !== b && (a.prefix.length === 0 || a.prefix.startsWith(b.prefix))) {
        throw new Error(`providerEventProcessors: 頭 "${a.prefix}" と "${b.prefix}" が重なる(空の頭も不可)`);
      }
    }
  }
}

export function createReplay(deps: ReplayDeps) {
  return async function runProviderEventReplay(input: { budgetMs: number }): Promise<ProviderEventReplayResult> {
    const processors = await deps.processors();
    assertDistinctPrefixes(processors);
    const prefixes = processors.map((processor) => processor.prefix);
    const now = deps.now?.() ?? new Date();
    const receivedBefore = new Date(now.getTime() - REPLAY_MIN_AGE_MS);
    const outcomes: ProviderEventReplayResult["outcomes"] = { processed: 0, skipped: 0, failed: 0 };
    let unhandled = 0;
    const tried = new Set<string>();
    const result = await runBudgetedBatches<PendingReceipt, number>({
      deadline: createDeadline(input.budgetMs, now),
      fetchNext: async (page) => {
        const rows = await deps.listUnprocessed({ prefixes, receivedBefore, maxAttempts: deps.maxAttempts, limit: PAGE_SIZE + tried.size });
        const items = rows.filter((row) => !tried.has(row.id)).slice(0, PAGE_SIZE);
        if (items.length === 0) return null;
        return { items, cursor: (page ?? 0) + 1 };
      },
      processChunk: async (rows) => {
        for (const row of rows) {
          tried.add(row.id);
          const processor = processors.find((candidate) => row.provider.startsWith(candidate.prefix));
          if (!processor) {
            unhandled += 1;
            continue;
          }
          outcomes[(await deps.processReceipt(row.id, processor.process)).status] += 1;
        }
      },
    });
    return { ...result, outcomes, unhandled };
  };
}
