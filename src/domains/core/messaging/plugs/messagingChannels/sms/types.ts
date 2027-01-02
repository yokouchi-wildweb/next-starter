// src/domains/core/messaging/plugs/messagingChannels/sms/types.ts
// お知らせの SMS の送り手の型(点 smsSender の約束)。業者へ渡す所だけを持ち、宛先の確かめ・守り・結果の写しは送信チャンネル(./createSmsChannel.ts)が持つ

import type { SmsSender } from "@/lib/sms/server";

/** provider = 配達の記録に残す業者の名前(英小文字。例 "twilio") */
export type MessagingSmsSender = SmsSender & { provider: string };
