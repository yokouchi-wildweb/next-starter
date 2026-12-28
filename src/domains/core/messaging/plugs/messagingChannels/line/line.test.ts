// LINE の送信チャンネルの項目の検査(push は偽物)
// - 既定は切(messaging の config の値 = enabled false)
// - 宛先は通知の許可が生きている LINE の身元の subject(友だちでないと分かっている宛先は外し、分からない宛先は送る)、本文はテキスト
// - 届かない人(unreachable) = 友だちでないと分かっている利用者、href = 友だち追加の URL
// - lib/line の LineApiError の retryable → transient(429・5xx・応答なし)/ 他 → permanent / LineApiError でない例外 → unknown
// - push に X-Line-Retry-Key の鍵 = lineRetryKey(冪等の鍵)を渡す(宛先ごとに違い、送り直しで同じ)
// 実行: pnpm test src/domains/core/messaging/plugs/messagingChannels/line
import { test } from "node:test";
import assert from "node:assert/strict";

import { LineApiError, lineRetryKey } from "@/lib/line";

import { messagingConfigDef } from "@/domains/core/messaging/config";
import { classifyLineError, createLineChannel } from "./createLineChannel";

test("既定は切(持ち主の既定値の channels.line.enabled = false)", () => {
  // 上流の既定は持ち主の既定値で見る(fork は messaging.config.ts で LINE を開けてよい)
  assert.equal(messagingConfigDef.defaults.channels.line.enabled, false);
  const channel = createLineChannel({ enabled: false, findRecipients: async () => [], push: async () => ({}) });
  assert.equal(channel.enabled, false);
  assert.equal(channel.key, "line");
});

test("宛先へテキストを push し、誤りを分類する", async () => {
  const pushed: [string, string][] = [];
  const channel = createLineChannel({
    enabled: true,
    findRecipients: async (ids) => ids.map((userId) => ({ userId, address: `L-${userId}`, friend: true })),
    push: async (to, text) => {
      if (to === "L-429") throw new LineApiError({ status: 429, body: "rate" });
      if (to === "L-400") throw new LineApiError({ status: 400, body: "bad" });
      if (to === "L-net") throw new LineApiError({ status: null, body: null, cause: new TypeError("fetch failed") });
      if (to === "L-other") throw new Error("boom");
      pushed.push([to, text]);
      return {};
    },
  });
  assert.deepEqual(await channel.resolveAddresses!(["u1"]), [{ userId: "u1", address: "L-u1" }]);
  const results = await channel.send(
    ["L-u1", "L-429", "L-400", "L-net", "L-other"].map((address) => ({ userId: "u1", address, messageKey: "shop.notice", idempotencyKey: "d1", content: { text: "こんにちは" } })),
  );
  assert.deepEqual(results.map((r) => r.kind), ["sent", "transient", "permanent", "transient", "unknown"]);
  assert.deepEqual(results.map((r) => ("reason" in r ? r.reason : null)), [null, "http_429", "http_400", "line_no_response", "send_threw"]);
  assert.deepEqual(pushed, [["L-u1", "こんにちは"]]);
});

test("push に再試行の鍵 = lineRetryKey(冪等の鍵) を渡す(宛先ごとに違い、送り直しで同じ)", async () => {
  const keys: [string, string][] = [];
  const channel = createLineChannel({
    enabled: true,
    findRecipients: async () => [],
    push: async (to, _text, options) => {
      keys.push([to, options.retryKey]);
      return {};
    },
  });
  const send = () =>
    channel.send(
      [
        ["L-a", "d1:0"],
        ["L-b", "d1:1"],
      ].map(([address, idempotencyKey]) => ({ userId: "u1", address, messageKey: "shop.notice", idempotencyKey, content: { text: "x" } })),
    );
  await send();
  await send();
  assert.deepEqual(keys.slice(0, 2), [
    ["L-a", lineRetryKey("d1:0")],
    ["L-b", lineRetryKey("d1:1")],
  ]);
  assert.notEqual(keys[0][1], keys[1][1]);
  assert.deepEqual(keys.slice(2), keys.slice(0, 2));
});

test("分類: 5xx は transient、LineApiError でない例外は unknown", () => {
  assert.deepEqual(classifyLineError(new LineApiError({ status: 503, body: "x" })), { kind: "transient", reason: "http_503" });
  assert.deepEqual(classifyLineError(new Error("LINE Messaging API エラー: 503 x")), { kind: "unknown", reason: "send_threw" });
});

test("宛先: 友だちでないと分かっている(friend false)宛先は外し、分からない(null)宛先は送る", async () => {
  const channel = createLineChannel({
    enabled: true,
    findRecipients: async () => [
      { userId: "u1", address: "L-1", friend: true },
      { userId: "u2", address: "L-2", friend: false },
      { userId: "u3", address: "L-3", friend: null },
    ],
    push: async () => ({}),
  });
  assert.deepEqual(await channel.resolveAddresses!(["u1", "u2", "u3"]), [
    { userId: "u1", address: "L-1" },
    { userId: "u3", address: "L-3" },
  ]);
});

test("届かない人: 友だちでないと分かっている(friend false)利用者だけ。友だち追加の URL があれば href(無ければ持たない)", async () => {
  const findRecipients = async () => [
    { userId: "u1", address: "L-1", friend: true },
    { userId: "u2", address: "L-2", friend: false },
    { userId: "u3", address: "L-3", friend: null },
  ];
  const withUrl = createLineChannel({ enabled: true, findRecipients, push: async () => ({}), friendAddUrl: "https://line.me/R/ti/p/@x" });
  assert.deepEqual(await withUrl.unreachable!.findUserIds(["u1", "u2", "u3"]), ["u2"]);
  assert.equal(withUrl.unreachable!.href, "https://line.me/R/ti/p/@x");
  const withoutUrl = createLineChannel({ enabled: true, findRecipients, push: async () => ({}) });
  assert.equal(withoutUrl.unreachable!.href, undefined);
});
