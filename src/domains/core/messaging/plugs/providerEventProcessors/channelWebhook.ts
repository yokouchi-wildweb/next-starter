// src/domains/core/messaging/plugs/providerEventProcessors/channelWebhook.ts
// 増設点 providerEventProcessors(providerEvent)の messaging の項目: 送信チャンネルの webhook の受け取りの記録
// (provider "messaging:<送信チャンネル>:<提供元>"、厳しい段で記録だけした行・当てるのに失敗した行)を、後で流す側(cron provider-event-replay)から
// 受け口と同じ当て方で配達の行と記録に当てる(message_events の一意で同じ事件は 2 度入らない)

import type { ProviderEventProcessor } from "@/domains/core/providerEvent/types";

import { MESSAGING_RECEIPT_PREFIX, processChannelWebhookReceipt } from "../../services/server/webhooks";

export const processor: ProviderEventProcessor = {
  prefix: MESSAGING_RECEIPT_PREFIX,
  process: processChannelWebhookReceipt,
};
