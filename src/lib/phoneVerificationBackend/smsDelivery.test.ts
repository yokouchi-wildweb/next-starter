// src/lib/phoneVerificationBackend/smsDelivery.test.ts
// SMS の送り手の結果 → 口の答え(コードが生きるか・誤り・ログ)と、項目 twilio の未設定。外部通信なし。
// 実行: pnpm test src/lib/phoneVerificationBackend/smsDelivery.test.ts
import { before, test, type TestContext } from "node:test";
import assert from "node:assert/strict";

import type { SmsOutcome } from "@/lib/sms/server";

let backend: typeof import("./index");
let delivery: typeof import("./smsDelivery");
let store: typeof import("./memoryStore");
let smsNode: typeof import("@/lib/sms/node");
let smsServer: typeof import("@/lib/sms/server");
let item: typeof import("./plugs/phoneVerification/twilio");
before(async () => {
  backend = await import("./index");
  delivery = await import("./smsDelivery");
  store = await import("./memoryStore");
  smsNode = await import("@/lib/sms/node");
  smsServer = await import("@/lib/sms/server");
  item = await import("./plugs/phoneVerification/twilio");
});

const PHONE = "+819012345678";
const NOW = Date.parse("2030-01-01T00:00:00Z");
const START = { userId: "u", phoneNumber: PHONE, ip: null, resendAt: new Date(NOW + 60_000) };

function setUp(t: TestContext, outcome?: SmsOutcome) {
  const warned = t.mock.method(console, "warn", () => {});
  const sender = smsNode.createFakeSmsSender();
  if (outcome) sender.answerWith(outcome);
  const now = () => NOW;
  const adapter = backend.createCodeSenderAdapter({
    implementation: "twilio",
    isConfigured: () => sender.isConfigured(),
    deliver: delivery.createSmsDelivery({ implementation: "twilio", sender, now }),
    now,
  });
  const operations = adapter.bind(store.createMemoryPhoneCodeStore());
  const receivedCode = () => /認証コード: (\d{6})/.exec(sender.sent[0].body)![1];
  const lines = () => warned.mock.calls.map((call) => call.arguments as unknown[]);
  /** ログのどこにも番号・コード・文が無い */
  const assertQuiet = () => {
    const all = JSON.stringify(lines());
    for (const secret of [PHONE, receivedCode(), "認証コード"]) assert.ok(!all.includes(secret));
  };
  return { sender, operations, receivedCode, lines, assertQuiet };
}

for (const outcome of [
  { outcome: "accepted", messageId: "SM1" },
  { outcome: "unknown", reason: "timeout" },
  { outcome: "unknown", reason: "connectionLost" },
  { outcome: "unknown", reason: "serverError" },
] as const satisfies SmsOutcome[]) {
  test(`${outcome.outcome} ${"reason" in outcome ? outcome.reason : ""}: 次へ進み、届いたコードが通る`, async (t) => {
    const { sender, operations, receivedCode, lines, assertQuiet } = setUp(t, outcome);
    const started = await operations.start(START);
    assert.ok(started.kind === "sent");
    assert.deepEqual(sender.sent, [{ to: PHONE, body: backend.phoneCodeText(receivedCode()), validForSeconds: 300 }]);
    const confirmed = await operations.confirm({ userId: "u", phoneNumber: PHONE, proof: { kind: "code", challengeId: started.challengeId, code: receivedCode() } });
    assert.equal(confirmed.phoneNumber, PHONE);
    assert.deepEqual(
      lines(),
      outcome.outcome === "unknown" ? [["[phoneVerificationBackend] result unknown", { implementation: "twilio", reason: outcome.reason }]] : [],
    );
    assertQuiet();
  });
}

test("refused: 口の誤りになり、ログは理由と業者の番号だけ", async (t) => {
  const cases = [
    { reason: "rateLimited", code: 20429, matches: (e: unknown) => e instanceof backend.PhoneVerificationRateLimitedError && e.retryAt === null },
    { reason: "invalidNumber", code: 21211, matches: (e: unknown) => e instanceof backend.PhoneVerificationFailedError && e.reason === "invalidNumber" },
    { reason: "unavailable", code: 20003, matches: (e: unknown) => e instanceof backend.PhoneVerificationFailedError && e.reason === "unavailable" },
    { reason: "unavailable", code: null, matches: (e: unknown) => e instanceof backend.PhoneVerificationFailedError && e.reason === "unavailable" },
  ] as const;
  for (const { reason, code, matches } of cases) {
    await t.test(`${reason} ${code}`, async (t) => {
      const { operations, lines, assertQuiet } = setUp(t, { outcome: "refused", reason, code });
      await assert.rejects(operations.start(START), (error: unknown) => matches(error) && (error as Error).cause === undefined);
      assert.deepEqual(lines()[0], ["[phoneVerificationBackend] refused by the provider", { implementation: "twilio", reason, code }]);
      assertQuiet();
    });
  }
});

test("項目 twilio: 鍵が無ければ読み込みと bind は通り、送る時だけ未設定の誤りになる", async (t) => {
  t.mock.method(console, "warn", () => {});
  const fetched = t.mock.method(globalThis, "fetch", async () => assert.fail("送ってはいけない"));
  const names = item.declaration.env.required;
  const saved = names.map((name) => [name, process.env[name]] as const);
  for (const name of names) delete process.env[name];
  try {
    assert.deepEqual(item.adapter.isConfigured(), { configured: false, missing: [...names] });
    await assert.rejects(item.adapter.bind(store.createMemoryPhoneCodeStore()).start(START), smsServer.SmsNotConfiguredError);
    assert.equal(fetched.mock.callCount(), 0);
  } finally {
    for (const [name, value] of saved) if (value !== undefined) process.env[name] = value;
  }
});
