// src/domains/core/auth/services/server/connections/events/receive.ts
// 提供元の出来事の汎用の受け口の本体(D54 (6) D61 (4)、route POST /api/webhook/[provider] だけが呼ぶ)。
// 提供元の項目の読み手は呼び手が渡す(ドメインは wiring を読まない)。
// 1. 項目の webhook を引く(無い・設定が揃わない = 404)→ 2. 署名を確かめる(通らない = 401)→ 3. 出来事に解く(解けない = 400)
// → 4. 出来事ごとに受け取りの記録(provider = "connection:<項目の名前>"、出来事の id、payload = 解いた出来事。同じ出来事の 2 度目は書かない)
// → 5. 厳しい段(切り替えの凍結)は記録だけで返す(処理は cron provider-event-replay)/ それ以外は 1 つずつ処理する(記録の取引とは別の取引)
// 処理の失敗は応答を変えない(提供元は 200 でないと再送を繰り返す。失敗した行は後で流し直す)。記録が書けない時は投げる(500: 提供元の再送に任せる)

import type { ConnectionProviderRegistry } from "@/lib/authBackend/points";
import { isFreezeStrict } from "@/lib/drizzle";
import { DomainError } from "@/lib/errors";
import { providerEventService } from "@/domains/core/providerEvent/services/server";

import { connectionReceiptProvider, dispatchConnectionEventReceipt } from "./dispatch";

type DispatchOutcome = Awaited<ReturnType<typeof dispatchConnectionEventReceipt>>;
import { toStoredEvent } from "./storedEvent";

export type ReceiveConnectionEventsInput = {
  registry: ConnectionProviderRegistry;
  /** 受け口の [provider](提供元の項目の名前) */
  providerName: string;
  rawBody: string;
  headers: Headers;
};

/** 出来事ごとの答え: deferred = 厳しい段で記録だけ / duplicate = 処理済みの重複 / ほかは処理の答え */
export type ReceiveConnectionEventsResult = {
  events: Array<{ eventId: string; outcome: DispatchOutcome | "deferred" | "duplicate" }>;
};

export async function receiveConnectionEvents(input: ReceiveConnectionEventsInput): Promise<ReceiveConnectionEventsResult> {
  const provider = input.registry.findWebhook(input.providerName);
  if (!provider?.webhook) throw new DomainError("この提供元の webhook は受けていません", { status: 404 });
  if (!provider.webhook.verify(input.rawBody, input.headers)) {
    throw new DomainError("webhook の署名が確かめられません", { status: 401 });
  }
  let events;
  try {
    events = provider.webhook.decode(input.rawBody);
  } catch (error) {
    console.error(`[connectionEvents] ${provider.name} の webhook の本文を解けない`, error);
    throw new DomainError("webhook の本文を解けません", { status: 400 });
  }

  const strict = isFreezeStrict();
  const results: ReceiveConnectionEventsResult["events"] = [];
  for (const event of events) {
    const receipt = await providerEventService.recordReceipt({
      provider: connectionReceiptProvider(provider.name),
      eventId: event.eventId,
      payload: toStoredEvent(event),
    });
    if (receipt.processed) {
      results.push({ eventId: event.eventId, outcome: "duplicate" });
      continue;
    }
    if (strict) {
      results.push({ eventId: event.eventId, outcome: "deferred" });
      continue;
    }
    results.push({ eventId: event.eventId, outcome: await dispatchConnectionEventReceipt(receipt.id) });
  }
  return { events: results };
}
