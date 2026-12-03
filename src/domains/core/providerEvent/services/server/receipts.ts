// src/domains/core/providerEvent/services/server/receipts.ts
// 提供元の出来事の受け取りの記録(D61 (4))。webhook の受け口の形: 署名を確かめる → 記録 → 処理(今は受け口の中で) → 処理済みの印
// - 同じ (provider, event_id) の 2 度目: 処理済みなら処理しない(重複を消す)。記録だけで処理が済んでいない行(処理の失敗・厳しい段)は処理し直す
// - 厳しい段(isFreezeStrict、@/lib/drizzle)で recordOnly の受け口: 記録だけして処理しない(processed_at は null のまま。後で流すのは汎用の受け口 02-5)
// 表の読み書きは store に渡す(本物 = ./store.ts、試しは偽物)

/** 受け取りの記録を書く入力。provider = 受け口の名前("payment:<提供元>"・"line"・"messaging:<送信チャンネル>:<提供元>") */
export type ProviderEventInput = { provider: string; eventId: string; payload: unknown };

/** 記録の答え: duplicate = 同じ出来事の行がもうあった、processed = その行が処理済み */
export type RecordReceiptResult = { id: string; duplicate: boolean; processed: boolean };

export type ReceiptStore<TTx> = {
  /** 1 行書く(同じ (provider, event_id) があれば書かずにその行を返す) */
  insert(input: ProviderEventInput, tx?: TTx): Promise<RecordReceiptResult>;
  /** 処理済みの印(processed_at = 今) */
  markProcessed(id: string, tx?: TTx): Promise<void>;
};

/** 受け取りの答え: skipped = 処理済みの重複で処理しなかった / deferred = 厳しい段で記録だけした / processed = 処理した */
export type ReceiveOutcome<R> =
  | { status: "skipped"; receiptId: string }
  | { status: "deferred"; receiptId: string }
  | { status: "processed"; receiptId: string; result: R };

export type ReceiveDeps<TTx> = { store: ReceiptStore<TTx>; isStrict: () => boolean };

export function createReceipts<TTx>(deps: ReceiveDeps<TTx>) {
  const recordReceipt = async (input: ProviderEventInput, tx?: TTx): Promise<RecordReceiptResult> => {
    if (input.provider.length === 0 || input.eventId.length === 0) throw new Error("recordReceipt: provider と eventId は空にできない");
    return deps.store.insert(input, tx);
  };

  /**
   * 記録 → 処理 → 処理済みの印。process が投げたら印を付けずに投げ直す(提供元の再送で処理し直す)。
   * shouldMark(result) が false の答えにも印を付けない(受け口が「失敗、送り直して」と答える時)
   */
  async function receive<R>(
    input: ProviderEventInput,
    process: () => Promise<R>,
    options: { recordOnlyWhenStrict?: boolean; shouldMark?: (result: R) => boolean } = {},
  ): Promise<ReceiveOutcome<R>> {
    const receipt = await recordReceipt(input);
    if (receipt.processed) return { status: "skipped", receiptId: receipt.id };
    if (options.recordOnlyWhenStrict && deps.isStrict()) return { status: "deferred", receiptId: receipt.id };
    const result = await process();
    if (options.shouldMark?.(result) ?? true) await deps.store.markProcessed(receipt.id);
    return { status: "processed", receiptId: receipt.id, result };
  }

  return { recordReceipt, markProcessed: (id: string, tx?: TTx) => deps.store.markProcessed(id, tx), receive };
}
