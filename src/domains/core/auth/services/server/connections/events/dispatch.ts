// src/domains/core/auth/services/server/connections/events/dispatch.ts
// 受け取りの記録 1 行を処理の項目(増設点 connectionEvents)へ渡す(受け口と後で流す側が同じこれを呼ぶ)。
// 1 行 = 1 つの取引(送り箱の withOutbox: 項目が積んだ外への副作用はコミットの後に押す):
//   行を押さえる(未処理だけ、FOR UPDATE SKIP LOCKED: 受け口と後で流す側が同じ行を 2 度処理しない)→ 出来事の主の身元を (issuer, subject) で引く
//   → 提供元 × 種類が合う項目を並びの順に呼ぶ(身元が無くても呼ぶ。門番で閉じたドメインの項目は外す)→ 処理済みの印(同じ取引)
// - 項目が投げたら取引ごと巻き戻り、取引の外で失敗を数える(attempt_count・last_error)。上限(RECEIPT_MAX_ATTEMPTS)に達した時に 1 度だけ隔離を記録する

import { gate } from "@/featureGate";
import { withOutbox } from "@/domains/core/outbox/services/server";
import { providerEventService, RECEIPT_MAX_ATTEMPTS } from "@/domains/core/providerEvent/services/server";

import type { ConnectionEventHandler, ConnectionEventIdentity } from "../../../../types";
import { connectionEvents } from "../../../../extensions/connectionEvents";
import { findIdentity } from "../store";
import { fromStoredEvent } from "./storedEvent";

/** 1 行の処理の答え: processed = 処理した / skipped = 処理済み・ほかが押さえている / failed = 項目か読みが失敗した(未処理のまま) */
export type DispatchOutcome = "processed" | "skipped" | "failed";

/** 開いたドメインの項目のうち、提供元 × 種類が合う物(並び = 生成の一覧の順) */
export function connectionEventHandlersFor(provider: string, kind: string): ConnectionEventHandler[] {
  return gate
    .plugs(connectionEvents)
    .map((entry) => entry.plug)
    .filter((handler) => handler.provider === provider && handler.kinds.includes(kind));
}

/** 受け取りの記録 1 行を処理する(投げない: 失敗は数えて failed) */
export async function dispatchConnectionEventReceipt(receiptId: string): Promise<DispatchOutcome> {
  try {
    return await withOutbox(async ({ tx }) => {
      const receipt = await providerEventService.claimUnprocessed(receiptId, tx);
      if (!receipt) return "skipped" as const;
      const event = fromStoredEvent(receipt.payload);
      const row = event.subject ? await findIdentity({ issuer: event.issuer, subject: event.subject }, tx) : null;
      const identity: ConnectionEventIdentity | null = row
        ? { id: row.id, userId: row.user_id, issuer: row.issuer, subject: row.subject }
        : null;
      const ctx = { provider: receipt.provider, event, identity, userId: identity?.userId ?? null, receiptId: receipt.id };
      for (const handler of connectionEventHandlersFor(receipt.provider, event.kind)) {
        await handler.handle(ctx, tx);
      }
      await providerEventService.markProcessed(receipt.id, tx);
      return "processed" as const;
    });
  } catch (error) {
    const attempts = await providerEventService.recordFailure(receiptId, error);
    if (attempts === RECEIPT_MAX_ATTEMPTS) {
      console.error(`[connectionEvents] 受け取り ${receiptId} は失敗が上限 ${RECEIPT_MAX_ATTEMPTS} 回に達したので隔離した(後で流さない)`, error);
    } else {
      console.error(`[connectionEvents] 受け取り ${receiptId} の処理に失敗(${attempts} 回目、後で流し直す)`, error);
    }
    return "failed";
  }
}
