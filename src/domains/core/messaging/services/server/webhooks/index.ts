// src/domains/core/messaging/services/server/webhooks/index.ts
//
// provider の webhook の受け口(/api/webhook/messaging/[channel]/[provider])の本体。route は結果を応答に写すだけ。
// - 知らない送信チャンネル・provider → 404 / 鍵(env)が無い → 503 / 検証の失敗 → 401
// - 検証の後、事件ごとに受け取りの記録(providerEvent、provider "messaging:<送信チャンネル>:<提供元>"・出来事の id = providerEventId・
//   payload = 正規化した事件 ./storedEvent.ts)を書く。処理済みの重複は当てない(duplicates に数える)
// - 厳しい段は記録だけ(deferred に数える)。後で流すのは providerEvent の cron provider-event-replay(この domain の項目
//   plugs/providerEventProcessors/channelWebhook.ts が processChannelWebhookReceipt を呼ぶ)
// - それ以外は providerEvent の processReceipt で 1 行 = 1 つの取引(押さえ → 当てる → 処理済みの印)。当てる誤りは投げる
//   (route が 500 にし、provider が送り直す。行は数えられ後でも流れる。押さえがあるので同時に 2 度は当てない)

import { providerEventService, type PendingReceipt, type ProcessReceiptOutcome } from "@/domains/core/providerEvent/services/server";
import { gate } from "@/featureGate";
import type { DbTransaction } from "@/lib/crud/server";
import { isFreezeStrict } from "@/lib/drizzle";
import type { ChannelWebhookEvent, MessageChannel } from "@/lib/messaging";

import { channels } from "../lists";
import { applyChannelWebhookEvents, type ApplyEventsResult } from "./applyEvents";
import { WebhookNotConfiguredError } from "./errors";
import { createDrizzleWebhookStore } from "./store";
import { channelOfReceiptProvider, fromStoredWebhookEvent, messagingReceiptProvider, toStoredWebhookEvent } from "./storedEvent";

export type ChannelWebhookResponse =
  | { status: 200; body: { ok: true; deferred: number } & ApplyEventsResult }
  | { status: 401 | 404 | 503; body: { ok: false; error: string } };

export type HandleWebhookDeps = {
  channels: Readonly<Record<string, MessageChannel>>;
  /** 事件を当てる(本物 = applyChannelWebhookEvents を tx の store で) */
  apply: (channel: string, events: readonly ChannelWebhookEvent[], tx: DbTransaction) => Promise<ApplyEventsResult>;
  /** 受け取りの記録(本物 = providerEventService.recordReceipt) */
  recordReceipt: typeof providerEventService.recordReceipt;
  /** 記録 1 行を押さえて処理し印を付ける(本物 = providerEventService.processReceipt) */
  processReceipt: (receiptId: string, process: (receipt: PendingReceipt, tx: DbTransaction) => Promise<void>) => Promise<ProcessReceiptOutcome>;
  /** 厳しい段か(本物 = isFreezeStrict) */
  isStrict: () => boolean;
};

const emptyResult = (): ApplyEventsResult => ({ stored: 0, duplicates: 0, skippedTracking: 0, unmatched: 0 });

export async function handleChannelWebhookWith(
  deps: HandleWebhookDeps,
  params: { channel: string; provider: string; rawBody: string; headers: Headers },
): Promise<ChannelWebhookResponse> {
  const webhook = deps.channels[params.channel]?.webhooks?.[params.provider];
  if (!webhook) return { status: 404, body: { ok: false, error: "unknown_webhook" } };
  let events;
  try {
    const verified = await webhook.verify({ rawBody: params.rawBody, headers: params.headers });
    events = webhook.normalize(verified);
  } catch (error) {
    if (error instanceof WebhookNotConfiguredError) {
      return { status: 503, body: { ok: false, error: "webhook_not_configured" } };
    }
    return { status: 401, body: { ok: false, error: "invalid_signature" } };
  }
  const total = emptyResult();
  let deferred = 0;
  const strict = deps.isStrict();
  for (const event of events) {
    const receipt = await deps.recordReceipt({
      provider: messagingReceiptProvider(params.channel, params.provider),
      eventId: event.providerEventId,
      payload: toStoredWebhookEvent(event),
    });
    if (receipt.processed) {
      total.duplicates += 1;
      continue;
    }
    if (strict) {
      deferred += 1;
      continue;
    }
    const applied: { result?: ApplyEventsResult } = {};
    const outcome = await deps.processReceipt(receipt.id, async (claimed, tx) => {
      applied.result = await deps.apply(params.channel, [fromStoredWebhookEvent(claimed.payload)], tx);
    });
    if (outcome.status === "failed") throw outcome.error;
    const result = applied.result;
    // skipped = 後で流す側がいま押さえている(そちらが当てる)
    if (outcome.status === "skipped" || !result) {
      total.duplicates += 1;
      continue;
    }
    for (const key of Object.keys(total) as (keyof ApplyEventsResult)[]) total[key] += result[key];
  }
  return { status: 200, body: { ok: true, deferred, ...total } };
}

/** 本物の当て方(tx の store・計測の門・今の時刻) */
function applyOnTx(channel: string, events: readonly ChannelWebhookEvent[], tx: DbTransaction): Promise<ApplyEventsResult> {
  return applyChannelWebhookEvents(
    { store: createDrizzleWebhookStore(tx), trackingEnabled: () => gate.enabled("messagingTracking"), now: () => new Date() },
    channel,
    events,
  );
}

/** 受け口の本体(本物の部品) */
export function handleChannelWebhook(params: {
  channel: string;
  provider: string;
  rawBody: string;
  headers: Headers;
}): Promise<ChannelWebhookResponse> {
  return handleChannelWebhookWith(
    {
      channels,
      apply: applyOnTx,
      recordReceipt: providerEventService.recordReceipt,
      processReceipt: providerEventService.processReceipt,
      isStrict: isFreezeStrict,
    },
    params,
  );
}

/** 後で流す側の処理: 押さえた記録 1 行(provider "messaging:<送信チャンネル>:<提供元>")の事件を当てる(providerEvent の取引の中) */
export async function processChannelWebhookReceipt(receipt: PendingReceipt, tx: DbTransaction): Promise<void> {
  await applyOnTx(channelOfReceiptProvider(receipt.provider), [fromStoredWebhookEvent(receipt.payload)], tx);
}

export { WebhookNotConfiguredError } from "./errors";
export { applyChannelWebhookEvents, type ApplyEventsResult, type WebhookStore } from "./applyEvents";
export { MESSAGING_RECEIPT_PREFIX } from "./storedEvent";
