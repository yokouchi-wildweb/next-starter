// src/domains/core/messaging/services/server/webhooks/index.ts
//
// provider の webhook の受け口(/api/webhook/messaging/[channel]/[provider])の本体。route は結果を応答に写すだけ。
// - 知らない送信チャンネル・provider → 404 / 鍵(env)が無い → 503 / 検証の失敗 → 401
// - 事件の当て方の誤りは投げる(route が 500 にし、provider が送り直す。事件は一度だけ入るので重ならない)
// - 検証の後、事件ごとに受け取りの記録(providerEvent、provider "messaging:<送信チャンネル>:<提供元>"・出来事の id = providerEventId)を書いてから当てる。
//   処理済みの重複は当てない(duplicates に数える)。厳しい段は記録だけ(deferred に数える、後で流すのは 02-5)

import { providerEventService } from "@/domains/core/providerEvent/services/server";
import { gate } from "@/featureGate";

import { channels } from "../lists";
import { applyChannelWebhookEvents, type ApplyEventsResult } from "./applyEvents";
import { WebhookNotConfiguredError } from "./errors";
import { drizzleWebhookStore } from "./store";
import type { MessageChannel } from "@/lib/messaging";

export type ChannelWebhookResponse =
  | { status: 200; body: { ok: true; deferred: number } & ApplyEventsResult }
  | { status: 401 | 404 | 503; body: { ok: false; error: string } };

export type HandleWebhookDeps = {
  channels: Readonly<Record<string, MessageChannel>>;
  apply: (channel: string, events: Parameters<typeof applyChannelWebhookEvents>[2]) => Promise<ApplyEventsResult>;
  /** 受け取りの記録 → 処理 → 処理済みの印(本物 = providerEventService.receive) */
  receive: typeof providerEventService.receive;
};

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
  const total: ApplyEventsResult = { stored: 0, duplicates: 0, skippedTracking: 0, unmatched: 0 };
  let deferred = 0;
  for (const event of events) {
    const outcome = await deps.receive(
      { provider: `messaging:${params.channel}:${params.provider}`, eventId: event.providerEventId, payload: event.raw ?? {} },
      () => deps.apply(params.channel, [event]),
      { recordOnlyWhenStrict: true },
    );
    if (outcome.status === "skipped") total.duplicates += 1;
    else if (outcome.status === "deferred") deferred += 1;
    else for (const key of Object.keys(total) as (keyof ApplyEventsResult)[]) total[key] += outcome.result[key];
  }
  return { status: 200, body: { ok: true, deferred, ...total } };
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
      apply: (channel, events) =>
        applyChannelWebhookEvents(
          { store: drizzleWebhookStore, trackingEnabled: () => gate.enabled("messagingTracking"), now: () => new Date() },
          channel,
          events,
        ),
      receive: providerEventService.receive,
    },
    params,
  );
}

export { WebhookNotConfiguredError } from "./errors";
export { applyChannelWebhookEvents, type ApplyEventsResult, type WebhookStore } from "./applyEvents";
