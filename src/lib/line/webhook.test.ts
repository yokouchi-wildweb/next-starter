// src/lib/line/webhook.test.ts
//
// LINE Webhook の署名の照合 (verifySignature) の検査 (LINE・DB なし)。
// - 本文の HMAC-SHA256 (base64) と同じ署名は true
// - 違う署名・長さが違う署名・空の署名・不正な base64 は例外を出さずに false
// 実行: pnpm test src/lib/line/webhook.test.ts
// (チャネルの値は ./channels を偽物に差し替える。tsx は CJS として読む → before() で import)
import { before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "crypto";

const SECRET = "test-channel-secret";
const BODY = JSON.stringify({ destination: "U0", events: [] });
const sign = (body: string, secret = SECRET) => createHmac("SHA256", secret).update(body).digest("base64");

mock.module("./channels", {
  namedExports: { getLineMessagingConfig: () => ({ channelAccessToken: "test-token", channelSecret: SECRET }) },
});

let verifySignature: typeof import("./webhook").verifySignature;

before(async () => {
  ({ verifySignature } = await import("./webhook"));
});

test("正しい署名は true", () => {
  assert.equal(verifySignature(BODY, sign(BODY)), true);
});

test("違う署名(別の秘密鍵・別の本文)は false", () => {
  assert.equal(verifySignature(BODY, sign(BODY, "other-secret")), false);
  assert.equal(verifySignature(BODY, sign(`${BODY} `)), false);
});

test("長さが違う署名は例外を出さずに false", () => {
  const valid = sign(BODY);
  assert.equal(verifySignature(BODY, valid.slice(0, -1)), false);
  assert.equal(verifySignature(BODY, `${valid}A`), false);
});

test("空の署名は false", () => {
  assert.equal(verifySignature(BODY, ""), false);
});

test("不正な base64(同じ長さで base64 にない文字を含む)は false", () => {
  const valid = sign(BODY);
  assert.equal(verifySignature(BODY, `${valid.slice(0, -2)}!!`), false);
  assert.equal(verifySignature(BODY, "!".repeat(valid.length)), false);
});

test("decodeWebhookBody: kind・eventId・時刻・subject(主の無い出来事は null)・中身そのまま", async () => {
  const { decodeWebhookBody } = await import("./webhook");
  const follow = { type: "follow", timestamp: 1700000000000, source: { type: "user", userId: "U1" }, webhookEventId: "E1", mode: "active", deliveryContext: { isRedelivery: false } };
  const join = { type: "join", timestamp: 1700000001000, source: { type: "group", groupId: "G1" }, webhookEventId: "E2", mode: "active", deliveryContext: { isRedelivery: false } };
  const events = decodeWebhookBody(JSON.stringify({ destination: "U0", events: [follow, join] }), "https://access.line.me#provider=P");
  assert.deepEqual(
    events.map((e) => [e.issuer, e.subject, e.eventId, e.kind, e.occurredAt.getTime()]),
    [
      ["https://access.line.me#provider=P", "U1", "E1", "follow", 1700000000000],
      ["https://access.line.me#provider=P", null, "E2", "join", 1700000001000],
    ],
  );
  assert.deepEqual(events[0]?.payload, follow);
  assert.throws(() => decodeWebhookBody(JSON.stringify({ events: [{ ...follow, webhookEventId: "" }] }), "i"));
  assert.throws(() => decodeWebhookBody("{}", "i"));
});
