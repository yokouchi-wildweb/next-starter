// src/domains/core/providerEvent/services/server/receipts.ts
// 提供元の出来事の受け取りの記録(D61 (4))。webhook の受け口の形: 署名を確かめる → 記録 → 処理 → 処理済みの印
// - 同じ (provider, event_id) の 2 度目: 書かずにその行を返す(処理済みなら受け口は処理しない = 重複を消す)
// - 処理は受け口が決める: 決済は受け口の中で印まで(厳しい段でも)、提供元のつながり・連絡は processReceipt(./process.ts、
//   厳しい段は記録だけで後で流す ./replay.ts)
// 表の読み書きは store に渡す(本物 = ./store.ts、試しは偽物)

/** 受け取りの記録を書く入力。provider = 受け口の名前("payment:<提供元>"・"connection:<提供元の項目>"・"messaging:<送信チャンネル>:<提供元>") */
export type ProviderEventInput = { provider: string; eventId: string; payload: unknown };

/** 記録の答え: duplicate = 同じ出来事の行がもうあった、processed = その行が処理済み */
export type RecordReceiptResult = { id: string; duplicate: boolean; processed: boolean };

export type ReceiptStore<TTx> = {
  /** 1 行書く(同じ (provider, event_id) があれば書かずにその行を返す) */
  insert(input: ProviderEventInput, tx?: TTx): Promise<RecordReceiptResult>;
  /** 処理済みの印(processed_at = 今) */
  markProcessed(id: string, tx?: TTx): Promise<void>;
};

export function createReceipts<TTx>(deps: { store: ReceiptStore<TTx> }) {
  const recordReceipt = async (input: ProviderEventInput, tx?: TTx): Promise<RecordReceiptResult> => {
    if (input.provider.length === 0 || input.eventId.length === 0) throw new Error("recordReceipt: provider と eventId は空にできない");
    return deps.store.insert(input, tx);
  };
  return { recordReceipt, markProcessed: (id: string, tx?: TTx) => deps.store.markProcessed(id, tx) };
}
