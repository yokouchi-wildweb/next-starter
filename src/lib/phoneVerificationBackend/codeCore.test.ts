// src/lib/phoneVerificationBackend/codeCore.test.ts
//
// サーバーがコードを作って照合する形の核 ./codeCore.ts を、記憶の中の置き場と偽の送る関数で確かめる(外部通信・DB なし)。
// 口の契約は phoneVerification.test.ts が fake(同じ道具で作る)に流す
// 実行: pnpm test src/lib/phoneVerificationBackend/codeCore.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";

import { BackendNoneSelectedError } from "@/lib/backends";

import type { PhoneCodeStore, PhoneVerificationOperations } from "./adapter";
import type { PhoneCodeMessage } from "./codeCore";

const PHONE = "+819012345678";
const OTHER_PHONE = "+819000000001";
const NOW = Date.parse("2030-01-01T00:00:00Z");
const RESEND_AT = new Date(NOW + 77_000);
const MINUTE = 60_000;

let lib: typeof import("./index");
let core: typeof import("./codeCore");
let errors: typeof import("./errors");
let memory: typeof import("./memoryStore");
const warned = mock.method(console, "warn", () => {});

before(async () => {
  lib = await import("./index");
  core = await import("./codeCore");
  errors = await import("./errors");
  memory = await import("./memoryStore");
});
beforeEach(() => warned.mock.resetCalls());

const digest = (value: string) => createHmac("sha256", "test-secret").update(value).digest("hex");

function setUp(overrides: Partial<PhoneCodeStore> = {}) {
  const clock = { now: NOW };
  const sent: PhoneCodeMessage[] = [];
  const fail: { deliver?: unknown } = {};
  const store = memory.createMemoryPhoneCodeStore(digest);
  const operations = lib
    .createCodeSenderAdapter({
      implementation: "test-sender",
      isConfigured: () => ({ configured: true }),
      now: () => clock.now,
      async deliver(message) {
        // 送る時には、もう記録がある
        assert.equal(store.rows().at(-1)?.endedAt, null);
        sent.push(message);
        if (fail.deliver) throw fail.deliver;
      },
    })
    .bind({ ...store, ...overrides });
  return { clock, sent, fail, store, operations };
}

async function send(operations: PhoneVerificationOperations, { userId = "u1", phoneNumber = PHONE } = {}) {
  const started = await operations.start({ userId, phoneNumber, ip: null, resendAt: RESEND_AT });
  assert.ok(started.kind === "sent");
  return started;
}
const confirm = (operations: PhoneVerificationOperations, challengeId: string, code: string, { userId = "u1", phoneNumber = PHONE } = {}) =>
  operations.confirm({ userId, phoneNumber, proof: { kind: "code", challengeId, code } });
const wrong = (code: string) => `${code.slice(0, -1)}${(Number(code.slice(-1)) + 1) % 10}`;
const rejected = (reason: string) => (error: unknown) => error instanceof errors.PhoneVerificationRejectedError && error.reason === reason;
/** 並べて走らせた結果の数え上げ(通った = "ok"、断り = 理由) */
async function outcomes(runs: Promise<unknown>[]) {
  const counts: Record<string, number> = {};
  for (const result of await Promise.allSettled(runs)) {
    const key = result.status === "fulfilled" ? "ok" : (result.reason as { reason: string }).reason;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

test("コードは 6 桁の数字で、先頭の 0 を残し、偏る範囲の乱数は引き直す", (t) => {
  const values = [4_294_967_295, 4_294_000_000, 42];
  const random = t.mock.method(crypto, "getRandomValues", (array: Uint32Array) => {
    array[0] = values.shift() ?? assert.fail("too many draws");
    return array;
  });
  assert.equal(core.generatePhoneCode(), "000042");
  assert.equal(random.mock.callCount(), 3);
  values.push(0, 4_293_999_999);
  assert.deepEqual([core.generatePhoneCode(), core.generatePhoneCode()], ["000000", "999999"]);
  random.mock.restore();
  for (let i = 0; i < 200; i++) assert.match(core.generatePhoneCode(), /^\d{6}$/);
});

test("start: 5 分・5 回のコードを記録して送り、期限と、受け取った送り直せる時刻を返す", async () => {
  const { operations, sent, store } = setUp();
  const started = await send(operations);
  const expiresAt = new Date(NOW + 5 * MINUTE);
  assert.deepEqual(started, { kind: "sent", challengeId: started.challengeId, expiresAt: expiresAt.toISOString(), resendAt: RESEND_AT.toISOString() });
  assert.deepEqual(sent, [{ phoneNumber: PHONE, code: sent[0]?.code, expiresAt }]);
  const [row] = store.rows();
  assert.ok(row);
  assert.deepEqual([row.id, row.userId, row.triesLeft, row.createdAt.getTime(), row.expiresAt, row.endedAt], [started.challengeId, "u1", 5, NOW, expiresAt, null]);
});

test("記録に番号もコードも残さず、hash は続きの id も覆う(同じ番号・同じコードでも行ごとに違う)", async (t) => {
  t.mock.method(crypto, "getRandomValues", (array: Uint32Array) => {
    array[0] = 123_456;
    return array;
  });
  const { operations, store } = setUp();
  await send(operations);
  await send(operations);
  const [first, second] = store.rows();
  assert.ok(first && second);
  assert.notEqual(first.numberHash, second.numberHash);
  assert.notEqual(first.codeHash, second.codeHash);
  assert.equal(first.codeHash, digest(`code:${first.id}:123456`));
  assert.equal(first.numberHash, digest(`number:${first.id}:${PHONE}`));
  const dump = JSON.stringify([first, second]);
  for (const secret of [PHONE, PHONE.slice(1), "123456"]) assert.ok(!dump.includes(secret));
});

test("confirm: 正しいコードは 1 回だけ通る", async () => {
  const { operations, sent } = setUp();
  const { challengeId } = await send(operations);
  const code = sent[0]?.code ?? "";
  const confirmed = await confirm(operations, challengeId, code);
  assert.equal(confirmed.phoneNumber, PHONE);
  await confirmed.discard({ isAppAccount: async () => assert.fail("no account to discard") });
  await assert.rejects(confirm(operations, challengeId, code), rejected("expired"));
});

test("confirm: 知らない id・形の違う id は invalid(形の違う id は置き場に渡さない)、token の証しは扱わない", async () => {
  const asked: string[] = [];
  const { operations } = setUp({
    find: async (id) => {
      asked.push(id);
      return null;
    },
  });
  const unknown = "00000000-0000-4000-8000-000000000000";
  for (const id of ["missing", "' or 1=1", unknown]) await assert.rejects(confirm(operations, id, "123456"), rejected("invalid"));
  assert.deepEqual(asked, [unknown]);
  await assert.rejects(operations.confirm({ userId: "u1", phoneNumber: PHONE, proof: { kind: "token", token: "t" } }), errors.PhoneVerificationUnsupportedError);
});

test("confirm: 別の利用者・別の番号は mismatch で、回数を使わない", async () => {
  const { operations, sent, store } = setUp();
  const { challengeId } = await send(operations);
  const code = sent[0]?.code ?? "";
  for (const other of [{ userId: "u2" }, { phoneNumber: OTHER_PHONE }]) {
    for (let i = 0; i < 6; i++) await assert.rejects(confirm(operations, challengeId, code, other), rejected("mismatch"));
  }
  assert.equal(store.rows()[0]?.triesLeft, 5);
  await confirm(operations, challengeId, code);
});

test("confirm: 5 分ちょうどから expired で、回数を使わない", async () => {
  const { operations, sent, store, clock } = setUp();
  const { challengeId } = await send(operations);
  clock.now = NOW + 5 * MINUTE;
  await assert.rejects(confirm(operations, challengeId, sent[0]?.code ?? ""), rejected("expired"));
  assert.equal(store.rows()[0]?.triesLeft, 5);
  clock.now -= 1;
  await confirm(operations, challengeId, sent[0]?.code ?? "");
});

test("confirm: 5 回目が正しければ通る。5 回目の誤りから後は、正しいコードでも exhausted", async () => {
  const passing = setUp();
  const first = await send(passing.operations);
  const code = passing.sent[0]?.code ?? "";
  for (let i = 0; i < 4; i++) await assert.rejects(confirm(passing.operations, first.challengeId, wrong(code)), rejected("invalid"));
  await confirm(passing.operations, first.challengeId, code);

  const failing = setUp();
  const second = await send(failing.operations);
  const right = failing.sent[0]?.code ?? "";
  for (let i = 0; i < 4; i++) await assert.rejects(confirm(failing.operations, second.challengeId, wrong(right)), rejected("invalid"));
  for (const input of [wrong(right), wrong(right), right]) await assert.rejects(confirm(failing.operations, second.challengeId, input), rejected("exhausted"));
  // 送り直せば新しいコードで通る
  const resent = await send(failing.operations);
  await confirm(failing.operations, resent.challengeId, failing.sent[1]?.code ?? "");
});

test("confirm: 同時の誤りは 5 回までしか比べず、同時の正しい答えは 1 本だけ通る", async () => {
  const guessing = setUp();
  const first = await send(guessing.operations);
  const guess = wrong(guessing.sent[0]?.code ?? "");
  assert.deepEqual(await outcomes(Array.from({ length: 20 }, () => confirm(guessing.operations, first.challengeId, guess))), { invalid: 4, exhausted: 16 });

  const { operations, sent } = setUp();
  const { challengeId } = await send(operations);
  assert.deepEqual(await outcomes(Array.from({ length: 4 }, () => confirm(operations, challengeId, sent[0]?.code ?? ""))), { ok: 1, expired: 3 });
});

test("confirm: 読んだ後に終わったコードは expired(回数切れと言わない)", async () => {
  const { operations, sent, store } = setUp({
    takeTry: async (id, now) => {
      await store.end(id, now);
      return store.takeTry(id, now);
    },
  });
  const { challengeId } = await send(operations);
  await assert.rejects(confirm(operations, challengeId, sent[0]?.code ?? ""), rejected("expired"));
});

test("送り直し: 受け付けられたら同じ利用者の前のコードだけを終える", async () => {
  const { operations, sent, clock } = setUp();
  const old = await send(operations);
  const other = await send(operations, { userId: "u2", phoneNumber: OTHER_PHONE });
  clock.now += MINUTE;
  const fresh = await send(operations);
  await assert.rejects(confirm(operations, old.challengeId, sent[0]?.code ?? ""), rejected("expired"));
  await confirm(operations, fresh.challengeId, sent[2]?.code ?? "");
  await confirm(operations, other.challengeId, sent[1]?.code ?? "", { userId: "u2", phoneNumber: OTHER_PHONE });
});

test("送り直し: 失敗したら新しい方だけを終え、前のコードは期限まで使える", async () => {
  const { operations, sent, store, fail, clock } = setUp();
  const old = await send(operations);
  clock.now += MINUTE;
  fail.deliver = new Error("down");
  await assert.rejects(send(operations), errors.PhoneVerificationFailedError);
  assert.deepEqual(store.rows().map(({ endedAt }) => endedAt?.getTime() ?? null), [null, clock.now]);
  await confirm(operations, old.challengeId, sent[0]?.code ?? "");
});

test("送れない時: 上限と番号の誤りはその誤り、設定なしはそのまま、ほかは unavailable。誤りにもログにも番号とコードが出ない", async () => {
  const retryAt = new Date(NOW + MINUTE);
  const text = `failed for ${PHONE}`;
  const cases: [unknown, (error: unknown) => boolean][] = [
    [new errors.PhoneVerificationRateLimitedError(retryAt, { cause: new Error(text) }), (e) => e instanceof errors.PhoneVerificationRateLimitedError && e.retryAt === retryAt],
    [new errors.PhoneVerificationFailedError("invalidNumber", { cause: new Error(text) }), (e) => e instanceof errors.PhoneVerificationFailedError && e.reason === "invalidNumber"],
    [new errors.PhoneVerificationFailedError("network"), (e) => e instanceof errors.PhoneVerificationFailedError && e.reason === "unavailable"],
    [Object.assign(new Error(text), { code: "provider/down" }), (e) => e instanceof errors.PhoneVerificationFailedError && e.reason === "unavailable"],
    ["thrown text", (e) => e instanceof errors.PhoneVerificationFailedError && e.reason === "unavailable"],
  ];
  for (const [thrown, expected] of cases) {
    const { operations, sent, fail } = setUp();
    fail.deliver = thrown;
    warned.mock.resetCalls();
    await assert.rejects(send(operations), (error: unknown) => {
      assert.ok(expected(error), String(error));
      assert.equal((error as Error).cause, undefined);
      const seen = `${String(error)} ${JSON.stringify(warned.mock.calls.map((call) => call.arguments))}`;
      for (const secret of [PHONE, sent[0]?.code ?? ""]) assert.ok(!seen.includes(secret));
      return true;
    });
    assert.equal(warned.mock.callCount(), 1);
  }
  const { operations, fail } = setUp();
  const notConfigured = (fail.deliver = new BackendNoneSelectedError("phoneVerification"));
  await assert.rejects(send(operations), (error: unknown) => error === notConfigured);
});

test("送れない時: 記録を終えられなくても、送れなかった理由を返す", async () => {
  const { operations, fail } = setUp({
    end: async () => {
      throw new Error(`db failed for ${PHONE}`);
    },
  });
  fail.deliver = new Error("down");
  await assert.rejects(send(operations), (error: unknown) => error instanceof errors.PhoneVerificationFailedError && error.reason === "unavailable");
  assert.equal(warned.mock.callCount(), 2);
  assert.ok(!JSON.stringify(warned.mock.calls.map((call) => call.arguments)).includes(PHONE));
});

test("画面の側: 提供元が送る形(client)の結果は扱わない", async () => {
  const client = lib.createCodeSenderClientAdapter({ implementation: "test-sender" });
  assert.deepEqual(client.isConfigured(), { configured: true });
  await assert.rejects(client.bind({ requestCode: async () => ({ kind: "client" }) }).start({ phoneNumber: PHONE, container: "c" }), errors.PhoneVerificationUnsupportedError);
});
