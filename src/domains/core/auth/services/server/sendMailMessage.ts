// src/domains/core/auth/services/server/sendMailMessage.ts
//
// 認証のメール(messages/ の連絡)を 1 つのメールアドレスへ送り、送れなかったら投げる。
// 呼び手は今までどおり投げた理由を DomainError(500) の文に入れる。
// 送れた = メールの配達の行が sent。それ以外(failed・unknown・suppressed・行が無い)は送れなかった扱い
// - 投げる文 = 理由の種類(配達の状態と送らなかった理由 reason から決めた語)+ 括弧に機械の値。宛先・送り手の本文は入れない(秘密を出さない)
// - unknown(送り手の結果が返らない)の多くは送信チャンネルが無い・鍵が無い・送り手が投げた時(どれかは配達の行 message_deliveries の last_error)

import { messagingService } from "@/domains/core/messaging/services/server";

type SendResult = Awaited<ReturnType<typeof messagingService.sendMessage>>;
type DeliveryOutcome = SendResult["deliveries"][number];

/** 送らなかった理由(配達の行の reason)の語 */
const REASON_WORDS: Record<string, string> = {
  no_address: "宛先のアドレスがありません",
  preference: "受け取りの設定で止められています",
  suppression: "宛先が送信停止の一覧にあります",
  throttled: "送る間隔の制限に当たりました",
  channel_off: "メールの送信チャンネルが止まっています",
  promotion_refused: "この送信チャンネルでは宣伝を送れません",
  promotion_closed: "宣伝のメールが閉じています",
  promotion_consent: "宣伝のメールの同意がありません",
};

/** 配達の状態の語(reason の無い時) */
const STATUS_WORDS: Record<string, string> = {
  unknown: "送信の結果が返りませんでした(送信チャンネルが無い・メールの鍵が無い・送り手の誤りなど)",
  failed: "送り手がメールを受け付けませんでした",
  bounced: "宛先に届きませんでした",
  suppressed: "宛先が送信停止の一覧にあります",
  canceled: "送信が取り消されました",
  queued: "送信が後回しになりました",
  sending: "送信が終わっていません",
};

/** 送れなかった理由の文(理由の種類の語 + 括弧に機械の値) */
export function mailFailureReason(delivery: DeliveryOutcome | undefined, dispatchStatus: SendResult["status"]): string {
  if (!delivery) {
    const word = dispatchStatus === "disabled" ? "このメールの連絡が止められています" : "メールの配達が作られませんでした";
    return `${word}(dispatch ${dispatchStatus})`;
  }
  const word = (delivery.reason ? REASON_WORDS[delivery.reason] : undefined) ?? STATUS_WORDS[delivery.status] ?? "送れませんでした";
  return `${word}(${[delivery.status, delivery.reason].filter(Boolean).join(": ")})`;
}

export async function sendMailMessage(
  message: Parameters<typeof messagingService.sendMessage>[0],
  address: string,
  vars: Record<string, unknown>,
): Promise<void> {
  const result = await messagingService.sendMessage(message, { recipient: { channel: "email", address }, vars });
  const delivery = result.deliveries.find((item) => item.channel === "email");
  if (delivery?.status === "sent") return;
  throw new Error(mailFailureReason(delivery, result.status));
}
