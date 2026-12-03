// src/domains/core/auth/plugs/providerEventProcessors/connectionEvents.ts
// 増設点 providerEventProcessors(providerEvent)の auth の項目: 提供元の出来事の受け取りの記録(provider "connection:<提供元の項目>")を、
// 後で流す側(cron provider-event-replay)から増設点 connectionEvents の項目へ渡す(受け口と同じ processConnectionEvent)

import type { ProviderEventProcessor } from "@/domains/core/providerEvent/types";

import { CONNECTION_RECEIPT_PREFIX, processConnectionEvent } from "../../services/server/connections/events/dispatch";

export const processor: ProviderEventProcessor = {
  prefix: CONNECTION_RECEIPT_PREFIX,
  process: processConnectionEvent,
};
