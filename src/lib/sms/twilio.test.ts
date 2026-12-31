// src/lib/sms/twilio.test.ts
// Twilio の送り手: 送る要求の形・答えごとの結果・2 度送らない・鍵が無い時(外部通信なし。fetch を差し替える)。
// 実行: pnpm test src/lib/sms/twilio.test.ts
import { before, test, type TestContext } from "node:test";
import assert from "node:assert/strict";

import type { SmsOutcome } from "./types";

let sms: typeof import("./server");
before(async () => {
  sms = await import("./server");
});

const KEYS = { accountSid: "AC-account", apiKeySid: "SK-key", apiKeySecret: "top-secret", sender: "+15005550006" };
const MESSAGE = { to: "+819012345678", body: "本文 & 123", validForSeconds: 299.9 };

const configOf = (keys: Partial<typeof KEYS>) => ({
  accountSid: () => keys.accountSid,
  apiKeySid: () => keys.apiKeySid,
  apiKeySecret: () => keys.apiKeySecret,
  sender: () => keys.sender,
});

type Answer = (init: RequestInit) => Promise<Response>;

/** fetch を差し替えて 1 通送る。どの答えでも fetch は 1 回だけで、ログは書かない */
async function sendWith(t: TestContext, answer: Answer, { message = MESSAGE, timeoutMs }: { message?: typeof MESSAGE; timeoutMs?: number } = {}) {
  const fetched = t.mock.method(globalThis, "fetch", (async (_url, init) => answer(init!)) as typeof fetch);
  const logs = (["log", "info", "warn", "error"] as const).map((level) => t.mock.method(console, level, () => {}));
  const outcome = await sms.createTwilioSmsSender({ config: configOf(KEYS), timeoutMs }).send(message);
  const calls = fetched.mock.calls.map((call) => call.arguments);
  assert.equal(calls.length, 1, "送るのは 1 回だけ");
  for (const log of logs) assert.equal(log.mock.callCount(), 0, "lib はログを書かない");
  fetched.mock.restore();
  for (const log of logs) log.mock.restore();
  return { outcome, url: String(calls[0][0]), init: calls[0][1]! };
}

const json = (status: number, body: unknown): Answer => async () => Response.json(body, { status });
const fetchFailed = (cause: unknown): Answer => async () => {
  throw new TypeError("fetch failed", { cause });
};
const systemError = (code: string, syscall?: string) => Object.assign(new Error(`${code} ${MESSAGE.to}`), { code, syscall });
/** 本文の途中で切れる応答 */
const brokenBody = (status: number): Answer => async () =>
  new Response(new ReadableStream({ start: (controller) => controller.error(new Error("terminated")) }), { status });
const untilAborted = (init: RequestInit) =>
  new Promise<never>((_, reject) => init.signal!.addEventListener("abort", () => reject(init.signal!.reason)));

test("送る要求: 宛先の URL・API キーの Basic 認証・form の 4 欄・転送を追わない", async (t) => {
  const { outcome, url, init } = await sendWith(t, json(201, { sid: "SM1", status: "queued" }));
  assert.deepEqual(outcome, { outcome: "accepted", messageId: "SM1" });
  assert.equal(url, "https://api.twilio.com/2010-04-01/Accounts/AC-account/Messages.json");
  assert.equal(init.method, "POST");
  assert.equal(init.redirect, "manual");
  assert.deepEqual(init.headers, {
    Authorization: `Basic ${Buffer.from("SK-key:top-secret").toString("base64")}`,
    "Content-Type": "application/x-www-form-urlencoded",
  });
  assert.deepEqual(Object.fromEntries(new URLSearchParams(init.body as string)), {
    To: MESSAGE.to,
    From: KEYS.sender,
    Body: MESSAGE.body,
    ValidityPeriod: "299",
  });
});

test("届けるのを諦める秒数は 1〜36000 の整数に収める", async (t) => {
  for (const [validForSeconds, expected] of [[0.4, "1"], [-5, "1"], [36_001, "36000"]] as const) {
    const { init } = await sendWith(t, json(201, {}), { message: { ...MESSAGE, validForSeconds } });
    assert.equal(new URLSearchParams(init.body as string).get("ValidityPeriod"), expected);
  }
});

test("答えごとの結果", async (t) => {
  const accepted: SmsOutcome = { outcome: "accepted", messageId: null };
  const refused = (reason: "invalidNumber" | "rateLimited" | "unavailable", code: number | null = null): SmsOutcome => ({ outcome: "refused", reason, code });
  const unknown = (reason: "timeout" | "connectionLost" | "serverError"): SmsOutcome => ({ outcome: "unknown", reason });
  const manyAddresses = (...errors: Error[]) => new AggregateError(errors);
  const cases: [name: string, answer: Answer, expected: SmsOutcome][] = [
    ["2xx で本文が JSON でない", async () => new Response("ok", { status: 200 }), accepted],
    ["2xx で本文が途中で切れた", brokenBody(201), accepted],
    ["番号の誤り", json(400, { code: 21211, message: `The number ${MESSAGE.to}` }), refused("invalidNumber", 21211)],
    ["SMS を受け取れない番号", json(400, { code: 21614 }), refused("invalidNumber", 21614)],
    ["429", json(429, { code: 20429 }), refused("rateLimited", 20429)],
    ["429 で本文なし", async () => new Response(null, { status: 429 }), refused("rateLimited")],
    ["送る速さの上限", json(400, { code: 14107 }), refused("rateLimited", 14107)],
    ["国が許されていない", json(400, { code: 21408 }), refused("unavailable", 21408)],
    ["受け取りを止めた番号", json(400, { code: 21610 }), refused("unavailable", 21610)],
    ["鍵の誤り", json(401, { code: 20003 }), refused("unavailable", 20003)],
    ["4xx で本文が途中で切れた", brokenBody(400), refused("unavailable")],
    ["番号のある 5xx", json(500, { code: 20500 }), refused("unavailable", 20500)],
    ["番号の無い 5xx", async () => new Response("<html>", { status: 503 }), unknown("serverError")],
    ["転送", async () => new Response(null, { status: 307, headers: { Location: "https://example.com" } }), refused("unavailable")],
    ["名前が引けない", fetchFailed(systemError("ENOTFOUND", "getaddrinfo")), refused("unavailable")],
    ["接続の拒否", fetchFailed(systemError("ECONNREFUSED", "connect")), refused("unavailable")],
    ["接続の時間切れ", fetchFailed(systemError("UND_ERR_CONNECT_TIMEOUT")), refused("unavailable")],
    ["どの住所にもつながらない", fetchFailed(manyAddresses(systemError("ETIMEDOUT", "connect"), systemError("ENETUNREACH", "connect"))), refused("unavailable")],
    ["途中の切断", fetchFailed(systemError("ECONNRESET", "read")), unknown("connectionLost")],
    ["送った後の時間切れ(OS)", fetchFailed(systemError("ETIMEDOUT", "read")), unknown("connectionLost")],
    ["知らない誤り", fetchFailed(undefined), unknown("connectionLost")],
  ];
  for (const [name, answer, expected] of cases) {
    assert.deepEqual((await sendWith(t, answer)).outcome, expected, name);
  }
});

test("時間切れ: 答えが来なければ unknown。本文を待つ間にも効く", async (t) => {
  const never = await sendWith(t, untilAborted, { timeoutMs: 5 });
  assert.deepEqual(never.outcome, { outcome: "unknown", reason: "timeout" });

  const slowBody = (status: number): Answer => async (init) =>
    new Response(new ReadableStream({ start: (controller) => void untilAborted(init).catch((error) => controller.error(error)) }), { status });
  assert.deepEqual((await sendWith(t, slowBody(201), { timeoutMs: 5 })).outcome, { outcome: "accepted", messageId: null });
  assert.deepEqual((await sendWith(t, slowBody(400), { timeoutMs: 5 })).outcome, { outcome: "refused", reason: "unavailable", code: null });
});

test("鍵が無い: 足りない名前を答え、送る前に投げる。誤りに値は入らない", async (t) => {
  const fetched = t.mock.method(globalThis, "fetch", async () => assert.fail("送ってはいけない"));
  const sender = sms.createTwilioSmsSender({ config: configOf({ ...KEYS, apiKeySecret: " ", sender: undefined }) });
  const missing = ["TWILIO_API_KEY_SECRET", "TWILIO_SENDER"];
  assert.deepEqual(sender.isConfigured(), { configured: false, missing });
  await assert.rejects(sender.send(MESSAGE), (error: unknown) => {
    assert.ok(error instanceof sms.SmsNotConfiguredError);
    assert.deepEqual(error.missing, missing);
    assert.equal(error.cause, undefined);
    for (const secret of [KEYS.accountSid, KEYS.apiKeySid, MESSAGE.to, MESSAGE.body]) assert.ok(!error.message.includes(secret));
    return true;
  });
  assert.equal(fetched.mock.callCount(), 0);
  assert.deepEqual(sms.createTwilioSmsSender({ config: configOf(KEYS) }).isConfigured(), { configured: true });
});
