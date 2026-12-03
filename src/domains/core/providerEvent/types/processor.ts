// src/domains/core/providerEvent/types/processor.ts
// 受け取りの記録を処理する項目(増設点 providerEventProcessors)と、処理を待つ記録の型。
// 項目 = <ドメイン>/plugs/providerEventProcessors/<名前>.ts の export const processor(0 個以上)。
// 記録の provider がその項目の prefix で始まる行を、後で流す側(runProviderEventReplay、cron provider-event-replay)が項目へ渡す。
// 受け口も同じ処理を processReceipt で走らせる(1 行 = 1 つの取引: 行を押さえ → 処理 → 処理済みの印)

import type { DbTransaction } from "@/lib/crud/server";

/** 処理を待つ受け取りの記録(押さえた行・後で流す候補) */
export type PendingReceipt = {
  id: string;
  /** 受け口の名前("connection:<提供元の項目>"・"messaging:<送信チャンネル>:<提供元>" …) */
  provider: string;
  eventId: string;
  /** 受け口が記録に書いた物(後で流す時もこれだけで処理できる形) */
  payload: unknown;
  attemptCount: number;
  receivedAt: Date;
};

/** 増設点 providerEventProcessors の項目 */
export type ProviderEventProcessor = {
  /** 受け持つ記録の provider の頭("connection:"・"messaging:")。項目どうしで重ならない */
  prefix: string;
  /** 記録 1 行を処理する(処理済みの印と同じ取引の中)。投げたら取引ごと戻り、失敗を数えて後で流し直す。何度呼ばれても同じ結果になる形で */
  process(receipt: PendingReceipt, tx: DbTransaction): Promise<void>;
};
