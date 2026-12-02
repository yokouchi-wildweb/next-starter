// 宣伝のメールの経路の判定(D229・D233): 種別の性質 consentRequired × 送信チャンネルの性質 promotionConsent
// - offeredChannels: 門が閉なら宣伝のメールの経路を外す(開・他の種別はそのまま、並びはそのまま)
// - assertOfferedChannels: 門が閉の間に宣伝のメールの経路を明示で指定したら 400
// - promotionConsentChannelsOf: 確かめを受ける経路だけ
// 実行: pnpm test src/domains/core/messaging/services/server/sendMessage/promotionEmail.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { DomainError } from "@/lib/errors";

import { assertOfferedChannels, offeredChannels, promotionConsentChannelsOf } from "./promotionEmail";
import { createTestChannel } from "./testHelpers";

const channels = { email: { ...createTestChannel("email"), promotionConsent: true }, inApp: createTestChannel("inApp"), sms: createTestChannel("sms") };

test("offeredChannels: 閉なら宣伝のメールを外し、開・他の種別はそのまま", () => {
  assert.deepEqual(offeredChannels(channels, "promotion", ["email", "inApp", "sms"], false), ["inApp", "sms"]);
  assert.deepEqual(offeredChannels(channels, "promotion", ["email", "inApp"], true), ["email", "inApp"]);
  assert.deepEqual(offeredChannels(channels, "announcement", ["email", "inApp"], false), ["email", "inApp"]);
  assert.deepEqual(offeredChannels(channels, "activity", ["email"], false), ["email"]);
});

test("assertOfferedChannels: 閉で宣伝のメールの明示は 400、他は通る", () => {
  assert.throws(
    () => assertOfferedChannels(channels, "promotion", ["inApp", "email"], false),
    (error) => error instanceof DomainError && error.status === 400,
  );
  assert.doesNotThrow(() => assertOfferedChannels(channels, "promotion", ["inApp"], false));
  assert.doesNotThrow(() => assertOfferedChannels(channels, "promotion", ["email"], true));
  assert.doesNotThrow(() => assertOfferedChannels(channels, "direct", ["email"], false));
});

test("promotionConsentChannelsOf: 確かめを受ける経路だけ(宣伝 × promotionConsent)", () => {
  assert.deepEqual(promotionConsentChannelsOf(channels, "promotion", ["inApp", "email", "sms"]), ["email"]);
  assert.deepEqual(promotionConsentChannelsOf(channels, "transactional", ["email"]), []);
});
