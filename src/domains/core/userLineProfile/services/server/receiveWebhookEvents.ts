// src/domains/core/userLineProfile/services/server/receiveWebhookEvents.ts
// LINE の webhook のイベントを、受け取りの記録(providerEvent、provider "line"・出来事の id = webhookEventId)を通して項目へ渡す。
// - 処理済みの重複(再送・同じ本文の 2 度目)は渡さない
// - 厳しい段は記録だけ(processed_at は null のまま、後で流すのは汎用の受け口 02-5)
// - 項目の失敗は dispatchWebhookEvents が記録して続ける(今どおり)ので、渡した後は処理済みの印を付ける

import type { LineWebhookEvent } from "@/lib/line";
import { providerEventService } from "@/domains/core/providerEvent/services/server";

import type { LineWebhookEventHandler } from "../../types/webhook";
import { dispatchWebhookEvents } from "./dispatchWebhookEvents";

export type ReceiveWebhookEventsDeps = { receive: typeof providerEventService.receive };

export async function receiveWebhookEventsWith(
  deps: ReceiveWebhookEventsDeps,
  events: readonly LineWebhookEvent[],
  handlers: readonly LineWebhookEventHandler[],
): Promise<void> {
  for (const event of events) {
    await deps.receive(
      { provider: "line", eventId: event.webhookEventId, payload: event },
      () => dispatchWebhookEvents([event], handlers),
      { recordOnlyWhenStrict: true },
    );
  }
}

export function receiveWebhookEvents(events: readonly LineWebhookEvent[], handlers: readonly LineWebhookEventHandler[]): Promise<void> {
  return receiveWebhookEventsWith({ receive: providerEventService.receive }, events, handlers);
}
