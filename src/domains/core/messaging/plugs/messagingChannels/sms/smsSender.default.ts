// src/domains/core/messaging/plugs/messagingChannels/sms/smsSender.default.ts
// お知らせの SMS の上流の送り手(Twilio、lib sms)。電話の確認の実装の選び方(選択表 phoneVerification)には左右されない

import { createTwilioSmsSender } from "@/lib/sms/server";

import type { MessagingSmsSender } from "./types";

export const smsSender: MessagingSmsSender = { provider: "twilio", ...createTwilioSmsSender() };
