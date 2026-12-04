// src/lib/line/webhook.ts
// LINE の webhook の署名の照合と、本文を提供元の出来事(connectionProviders の webhook の形)に解く部分。
// 受け口は汎用の /api/webhook/[provider](ドメイン認証)。LINE の項目(./connectionProvider)の webhook がここを使う

import { createHmac, timingSafeEqual } from "crypto";

import type { ConnectionEvent } from "@/lib/authBackend/points";

import { getLineMessagingConfig } from "./channels";
import type { LineWebhookBody } from "./types";

/**
 * 秘密を渡して LINE Webhook の署名を検証する（タイミングセーフ比較）。
 * リクエストボディの HMAC-SHA256 ダイジェスト（base64）と x-line-signature ヘッダーを比較する。
 * base64 の文字列どうしを比べる（デコードし直すと不正な文字が黙って捨てられ、別の文字列が一致しうるため）。
 * 長さが違う・空の署名は例外を出さずに false。
 */
export function verifySignatureWith(channelSecret: string, body: string, signature: string): boolean {
  const digest = createHmac("SHA256", channelSecret).update(body).digest("base64");
  const expected = Buffer.from(digest);
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length) {
    return false;
  }
  return timingSafeEqual(expected, actual);
}

/** Messaging API チャネルの秘密(env)で署名を検証する(未設定なら投げる) */
export function verifySignature(body: string, signature: string): boolean {
  return verifySignatureWith(getLineMessagingConfig().channelSecret, body, signature);
}

/**
 * 署名の通った LINE の本文を出来事の並びに解く。
 * kind = イベントの type、eventId = webhookEventId、occurredAt = timestamp、subject = source.userId(無ければ null: グループ・トークルームの参加など)、
 * payload = LINE のイベントそのまま。issuer は呼び手(LINE の項目)が渡す
 */
export function decodeWebhookBody(rawBody: string, issuer: string): ConnectionEvent[] {
  const body = JSON.parse(rawBody) as LineWebhookBody;
  if (!body || !Array.isArray(body.events)) throw new Error("LINE の webhook の本文に events が無い");
  return body.events.map((event) => {
    if (typeof event.webhookEventId !== "string" || !event.webhookEventId) {
      throw new Error("LINE の webhook のイベントに webhookEventId が無い");
    }
    return {
      issuer,
      subject: event.source?.userId ?? null,
      eventId: event.webhookEventId,
      kind: event.type,
      occurredAt: new Date(event.timestamp),
      payload: event,
    };
  });
}
