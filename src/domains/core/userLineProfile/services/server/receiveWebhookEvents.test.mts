// src/domains/core/userLineProfile/services/server/receiveWebhookEvents.ts のテスト(偽の受け取りの記録)。
// 実行: pnpm test src/domains/core/userLineProfile/services/server/receiveWebhookEvents.test.mts
import assert from "node:assert/strict";
import { test } from "node:test";

import type { LineWebhookEvent } from "@/lib/line";

import { receiveWebhookEventsWith, type ReceiveWebhookEventsDeps } from "./receiveWebhookEvents.ts";

const event = (id: string, type = "follow"): LineWebhookEvent => ({
  type,
  timestamp: 0,
  source: { type: "user", userId: "U1" },
  mode: "active",
  webhookEventId: id,
  deliveryContext: { isRedelivery: false },
});

test("イベントごとに provider line・webhookEventId で記録を通し、処理済みの重複と厳しい段の記録だけは項目へ渡さない", async () => {
  const seen: string[] = [];
  const handled: string[] = [];
  const receive: ReceiveWebhookEventsDeps["receive"] = async (input, process, options) => {
    seen.push(`${input.provider}|${input.eventId}|${options?.recordOnlyWhenStrict}`);
    if (input.eventId === "e2") return { status: "skipped", receiptId: "r2" };
    if (input.eventId === "e3") return { status: "deferred", receiptId: "r3" };
    return { status: "processed", receiptId: "r1", result: await process() };
  };
  await receiveWebhookEventsWith({ receive }, [event("e1"), event("e2"), event("e3")], [
    { eventType: "follow", handle: async (e) => void handled.push(e.webhookEventId) },
  ]);
  assert.deepEqual(seen, ["line|e1|true", "line|e2|true", "line|e3|true"]);
  assert.deepEqual(handled, ["e1"]);
});
