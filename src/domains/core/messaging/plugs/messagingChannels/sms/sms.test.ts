// SMS の送信チャンネルの項目の検査(送り手は記憶の中の偽物)
// - 既定は切。宛先は確かめ済みの番号で、送る直前に引き直した今の番号と違えば送らない。引けなければ一時の失敗
// - 番号を直に渡した送信・空の文・長すぎる文は送らない
// - 送り手の結果の写し(分からない時は unknown のまま)。理由とログに番号と本文が無い
// 実行: pnpm test src/domains/core/messaging/plugs/messagingChannels/sms
import { mock, test } from "node:test";
import assert from "node:assert/strict";

import type { ChannelSendTarget } from "@/lib/messaging";
import { createFakeSmsSender } from "@/lib/sms/node";
import { SmsNotConfiguredError, type SmsMessage, type SmsOutcome } from "@/lib/sms/server";

import { messagingConfigDef } from "@/domains/core/messaging/config";
import { DELIVERY_ERROR_FALLBACK, deliveryErrorText } from "@/domains/core/messaging/constants/deliveryErrors";
import { createSmsChannel, smsFailureOf, type SmsChannelDeps } from "./createSmsChannel";

const NUMBER = "+15005550006";
const BODY = "秘密の本文";

function setup(overrides: Partial<SmsChannelDeps> = {}) {
  const fake = createFakeSmsSender();
  const numbers = new Map([["u1", NUMBER]]);
  /** 守りが数えた回数と、間隔を戻した回数 */
  const guard = { reserved: 0, released: 0 };
  const channel = createSmsChannel({
    enabled: true,
    sender: { provider: "fake", ...fake },
    findVerifiedNumbers: async (ids) => ids.flatMap((userId) => (numbers.has(userId) ? [{ userId, address: numbers.get(userId)! }] : [])),
    guards: {
      async reserve() {
        guard.reserved += 1;
        return { allowed: true, releaseInterval: async () => void (guard.released += 1) };
      },
    },
    serviceName: "テスト店",
    maxLength: 70,
    validForSeconds: 600,
    ...overrides,
  });
  return { fake, numbers, channel, guard };
}

const target = (overrides: Partial<ChannelSendTarget> = {}): ChannelSendTarget => ({
  userId: "u1",
  address: NUMBER,
  messageKey: "shop.notice",
  idempotencyKey: "d1",
  content: { text: BODY },
  ...overrides,
});

test("上流の既定は切で、長さの上限は日本語 2 通分", () => {
  assert.equal(messagingConfigDef.defaults.channels.sms.enabled, false);
  assert.equal(messagingConfigDef.defaults.channels.sms.maxLength, 134);
  assert.throws(() => messagingConfigDef.compose({ channels: { sms: { validForSeconds: 99_999 } } }));
  assert.throws(() => messagingConfigDef.compose({ channels: { sms: { limits: { totalPartsPerDay: 0 } } } }), "0 で上限を外せない");
  assert.equal(setup({ enabled: false }).channel.enabled, false);
  assert.equal(setup().channel.refusesPromotion, true);
});

test("確かめ済みの番号へ 1 通送り、業者の番号つきで sent にする", async () => {
  const { fake, channel } = setup();
  assert.deepEqual(await channel.resolveAddresses!(["u1", "u2"]), [{ userId: "u1", address: NUMBER }]);
  assert.deepEqual(await channel.send([target()]), [{ address: NUMBER, kind: "sent", provider: "fake", providerMessageId: "fake" }]);
  assert.deepEqual(fake.sent, [{ to: NUMBER, body: BODY, validForSeconds: 600 }]);
});

test("送る直前に番号が変わった・消えた利用者と、番号を直に渡した送信は送らない", async () => {
  const { fake, numbers, channel, guard } = setup();
  numbers.set("u1", "+15005550001");
  const changed = await channel.send([target(), target({ userId: "gone" }), target({ userId: null })]);
  assert.deepEqual(changed.map((r) => [r.kind, "reason" in r && r.reason]), [
    ["permanent", "sms_number_changed"],
    ["permanent", "sms_number_changed"],
    ["permanent", "sms_user_required"],
  ]);
  assert.equal(guard.reserved, 0, "送らない物は数えない");
  assert.equal(fake.sent.length, 0);
});

test("送る直前に番号を引けなければ送らず一時の失敗にし、誤りの中身をログに出さない", async () => {
  const warn = mock.method(console, "warn", () => {});
  try {
    const { fake, channel } = setup({
      findVerifiedNumbers: async () => {
        throw new Error(`params: ${NUMBER}`);
      },
    });
    const [result] = await channel.send([target()]);
    assert.deepEqual([result.kind, "reason" in result && result.reason], ["transient", "sms_number_check_failed"]);
    assert.equal(fake.sent.length, 0);
    assert.ok(!JSON.stringify(warn.mock.calls.map((call) => call.arguments)).includes(NUMBER));
  } finally {
    warn.mock.restore();
  }
});

test("空の文と、上限を超えた文は送らない", async () => {
  const { fake, channel } = setup();
  const results = await channel.send([target({ content: {} }), target({ content: { text: "あ".repeat(71) } })]);
  assert.deepEqual(results.map((r) => "reason" in r && r.reason), ["sms_empty_text", "sms_text_too_long"]);
  assert.equal(fake.sent.length, 0);
});

test("結果の写し: 分からない時は unknown、断りは理由と業者の番号で分ける", async () => {
  const cases: [Exclude<SmsOutcome, { outcome: "accepted" }>, string, string][] = [
    [{ outcome: "unknown", reason: "timeout" }, "unknown", "sms_timeout"],
    [{ outcome: "unknown", reason: "serverError" }, "unknown", "sms_server_error"],
    [{ outcome: "refused", reason: "invalidNumber", code: 21211 }, "permanent", "sms_invalid_number_21211"],
    [{ outcome: "refused", reason: "rateLimited", code: 20429 }, "transient", "sms_rate_limited_20429"],
    [{ outcome: "refused", reason: "unavailable", code: 21408 }, "permanent", "sms_unavailable_21408"],
    [{ outcome: "refused", reason: "unavailable", code: null }, "transient", "sms_unavailable"],
  ];
  for (const [outcome, kind, reason] of cases) {
    assert.deepEqual(smsFailureOf(outcome), { kind, reason });
    const { fake, channel, guard } = setup();
    fake.answerWith(outcome);
    const [result] = await channel.send([target()]);
    assert.deepEqual(result, { address: NUMBER, kind, reason, provider: "fake" });
    assert.ok(!reason.includes(NUMBER) && !reason.includes(BODY));
    assert.equal(fake.sent.length, 1, "自分では送り直さない");
    // 管理の画面が符号として読める形で、文が在る
    assert.match(reason, /^[a-z][a-z0-9_]{0,63}$/);
    assert.notEqual(deliveryErrorText(reason), DELIVERY_ERROR_FALLBACK);
    assert.deepEqual(guard, { reserved: 1, released: outcome.outcome === "refused" ? 1 : 0 });
  }
});

test("守りに断られたら送らず、その分類と理由を返す。全体の上限は 1 束で 1 行だけ警告する", async () => {
  const warn = mock.method(console, "warn", () => {});
  try {
    const { fake, channel } = setup({ guards: { reserve: async () => ({ allowed: false, kind: "permanent", reason: "sms_limit_total" }) } });
    const results = await channel.send([target(), target({ idempotencyKey: "d2" })]);
    assert.deepEqual(results[0], { address: NUMBER, kind: "permanent", reason: "sms_limit_total", provider: "fake" });
    assert.equal(fake.sent.length, 0);
    assert.equal(warn.mock.callCount(), 1);
    assert.ok(!String(warn.mock.calls[0].arguments[0]).includes(NUMBER));
  } finally {
    warn.mock.restore();
  }
});

test("業者の鍵が無ければ、数えも送りもしない", async () => {
  const fake = createFakeSmsSender();
  const { channel, guard } = setup({ sender: { ...fake, provider: "fake", isConfigured: () => ({ configured: false, missing: ["X"] }) } });
  assert.deepEqual(await channel.send([target()]), [{ address: NUMBER, kind: "permanent", reason: "sms_not_configured", provider: "fake" }]);
  assert.equal(fake.sent.length + guard.reserved, 0);
});

test("失敗の符号の文: 業者の番号は文に添え、知らない符号は共通の文", () => {
  assert.equal(deliveryErrorText("sms_unavailable_21408"), `${deliveryErrorText("sms_unavailable")}(エラー番号 21408)`);
  assert.equal(deliveryErrorText("unknown_1"), DELIVERY_ERROR_FALLBACK);
});

test("送り手が投げた時: 鍵が無い → permanent、ほか → unknown。例外の文は残さない", async () => {
  const thrown = (error: Error) =>
    setup({ sender: { provider: "fake", isConfigured: () => ({ configured: true }), send: async () => Promise.reject(error) } }).channel.send([target()]);
  assert.deepEqual(await thrown(new SmsNotConfiguredError("fake", ["X"])), [{ address: NUMBER, kind: "permanent", reason: "sms_not_configured", provider: "fake" }]);
  assert.deepEqual(await thrown(new Error(`${NUMBER} ${BODY}`)), [{ address: NUMBER, kind: "unknown", reason: "send_threw", provider: "fake" }]);
});

test("10 件ずつ並べて送り、結果は渡した順", async () => {
  let running = 0;
  let most = 0;
  const numberOf = (i: number) => `+1500555${String(i).padStart(4, "0")}`;
  const { channel } = setup({
    findVerifiedNumbers: async (ids) => ids.map((userId) => ({ userId, address: numberOf(Number(userId)) })),
    sender: {
      provider: "fake",
      isConfigured: () => ({ configured: true }),
      async send({ to }: SmsMessage) {
        most = Math.max(most, (running += 1));
        await new Promise((resolve) => setImmediate(resolve));
        running -= 1;
        return { outcome: "accepted", messageId: to };
      },
    },
  });
  const targets = Array.from({ length: 25 }, (_, i) => target({ userId: String(i), address: numberOf(i) }));
  const results = await channel.send(targets);
  assert.deepEqual(results.map((r) => r.address), targets.map((t) => t.address));
  assert.equal(most, 10);
});

test("番号の無い人の案内先と文は、確かめる画面が使える時だけ出る。要約から文を組む", async () => {
  const connectTexts = { required: "要ります", button: "確かめる", state: "まだです" };
  assert.equal(setup().channel.connectHref, undefined);
  let open = false;
  const { channel } = setup({ connectHref: () => (open ? "/phone" : undefined), connectTexts });
  assert.equal(channel.connectHref, undefined);
  open = true;
  assert.equal(channel.connectHref, "/phone");
  assert.deepEqual(channel.connectTexts, connectTexts);
  assert.deepEqual(await channel.renderFromSummary!({ title: "題", body: "本文" }), { text: "【テスト店】本文" });
});
