// src/domains/core/auth/services/server/connections/events/replay.ts
// 未処理の受け取りの記録を後で流し直す(D61 (4) の厳しい段で記録だけした行・処理に失敗した行)。cron connection-events-replay だけが呼ぶ。
// - 対象 = webhook を受ける提供元の項目(呼び手が渡す読み手の listWebhooks)の記録だけ(連絡・決済の受け口の行は流さない)
// - 受けて REPLAY_MIN_AGE_MS より前の行を古い順に(受け口がいま処理中の行と取り合わない。取り合っても行の押さえで 2 度は処理しない)
// - 失敗が上限(RECEIPT_MAX_ATTEMPTS)の行は拾わない(隔離)。1 行の失敗は数えて次へ(dispatch が投げない)
// - 時間の予算の内(runBudgetedBatches + createDeadline、@/lib/cron)。何度流しても同じ(処理済みの印は処理と同じ取引)

import type { ConnectionProviderRegistry } from "@/lib/authBackend/points";
import { createDeadline, runBudgetedBatches, type RunBudgetedBatchesResult } from "@/lib/cron";
import { providerEventService, RECEIPT_MAX_ATTEMPTS } from "@/domains/core/providerEvent/services/server";

import { dispatchConnectionEventReceipt, type DispatchOutcome } from "./dispatch";

/** 受けてからこの時間が過ぎた行だけを流す */
export const REPLAY_MIN_AGE_MS = 60_000;
const PAGE_SIZE = 50;

export type ConnectionEventReplayResult = RunBudgetedBatchesResult & { outcomes: Record<DispatchOutcome, number> };

export async function runConnectionEventReplay(input: {
  registry: ConnectionProviderRegistry;
  /** 時間の予算(ms)。cron の maxDuration から余裕を引いた値 */
  budgetMs: number;
}): Promise<ConnectionEventReplayResult> {
  const providers = input.registry.listWebhooks().map((provider) => provider.name);
  const receivedBefore = new Date(Date.now() - REPLAY_MIN_AGE_MS);
  const outcomes: Record<DispatchOutcome, number> = { processed: 0, skipped: 0, failed: 0 };
  // 1 回の実行の中で失敗した行はもう拾わない(同じ行を予算いっぱい繰り返さない)
  const tried = new Set<string>();
  const result = await runBudgetedBatches<string, number>({
    deadline: createDeadline(input.budgetMs),
    fetchNext: async (page) => {
      const rows = await providerEventService.listUnprocessed({
        providers,
        receivedBefore,
        maxAttempts: RECEIPT_MAX_ATTEMPTS,
        limit: PAGE_SIZE + tried.size,
      });
      const items = rows.map((row) => row.id).filter((id) => !tried.has(id)).slice(0, PAGE_SIZE);
      if (items.length === 0) return null;
      return { items, cursor: (page ?? 0) + 1 };
    },
    processChunk: async (ids) => {
      for (const id of ids) {
        tried.add(id);
        outcomes[await dispatchConnectionEventReceipt(id)] += 1;
      }
    },
  });
  return { ...result, outcomes };
}
