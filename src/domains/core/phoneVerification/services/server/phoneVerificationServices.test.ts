// src/domains/core/phoneVerification/services/server/phoneVerificationServices.test.ts
//
// 確認を始める startPhoneVerification(送る前の守りも)と証しを照らす verifyPhone(DB・提供元なし。口は偽物、user の書き手・auth の判定・rateLimit も偽物)
// 実行: pnpm test src/domains/core/phoneVerification/services/server/phoneVerificationServices.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { after, before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

import { createNoneAdapter } from "@/lib/backends";
import { DomainError } from "@/lib/errors";
import type { PhoneCodeStore, PhoneVerificationAdapter, PhoneVerificationConfirmInput, PhoneVerificationOperations } from "@/lib/phoneVerificationBackend/server";

const PHONE = "+819012345678";
const USED = "+819000000009";
const VERIFIED_AT = new Date("2030-01-01T00:00:00Z");

const state = { writeError: null as unknown };
const calls: string[] = [];

mock.module("@/domains/core/user/services/server/helpers/assertPhoneAvailability", {
  namedExports: {
    assertPhoneAvailability: async ({ phoneNumber, excludeUserId }: { phoneNumber: string; excludeUserId?: string }) => {
      calls.push(`available:${excludeUserId}`);
      if (phoneNumber === USED) throw new DomainError("この電話番号は既に使用されています", { status: 409 });
    },
  },
});
mock.module("@/domains/core/user/services/server/phoneVerification", {
  namedExports: {
    updatePhoneVerified: async ({ userId, phoneNumber }: { userId: string; phoneNumber: string }) => {
      calls.push(`write:${userId}:${phoneNumber}`);
      if (state.writeError) throw state.writeError;
      return { phoneNumber, phoneVerifiedAt: VERIFIED_AT };
    },
  },
});
const INTERVAL_RESET = new Date(Date.now() + 98 * 3_600_000);
type LimitInput = import("@/domains/core/rateLimit/services/server").ConsumeRateLimitInput;
/** 上限の偽物: scope → 断る時の resetAt。peek と consume(同時の要求が先に数えた時)で別に置く */
const limits = { peek: new Map<string, Date>(), consume: new Map<string, Date>() };
const peeked: LimitInput[] = [];
const counted: LimitInput[] = [];
const limitFake = (seen: LimitInput[], refusing: Map<string, Date>) => async (input: LimitInput) => {
  seen.push(input);
  const resetAt = refusing.get(input.key.scope);
  // 通る上限の resetAt は遠くに置く(待ち時間に混ざれば文で分かる)
  const free = input.key.scope === "phoneVerification.interval" ? INTERVAL_RESET : new Date(Date.now() + 99 * 3_600_000);
  return { allowed: !resetAt, remaining: 0, count: 1, resetAt: resetAt ?? free };
};
mock.module("@/domains/core/rateLimit/services/server", {
  namedExports: { peekRateLimit: limitFake(peeked, limits.peek), consumeRateLimit: limitFake(counted, limits.consume) },
});
const isAppAccount = async () => false;
mock.module("@/domains/core/auth/services/server/identity", { namedExports: { isAppAccount } });

let backend: typeof import("@/lib/phoneVerificationBackend/server");
let services: typeof import("./index");
let texts: typeof import("../../constants/texts").PHONE_VERIFICATION_TEXTS;
const savedSecret = process.env.AUTH_JWT_SECRET;
const warned = mock.method(console, "warn", () => {});

before(async () => {
  process.env.AUTH_JWT_SECRET = "test-secret";
  backend = await import("@/lib/phoneVerificationBackend/server");
  services = await import("./index");
  texts = (await import("../../constants/texts")).PHONE_VERIFICATION_TEXTS;
});
beforeEach(() => {
  state.writeError = null;
  calls.length = 0;
  stores.length = 0;
  peeked.length = 0;
  counted.length = 0;
  limits.peek.clear();
  limits.consume.clear();
  warned.mock.resetCalls();
});
after(() => {
  backend.setPhoneVerificationAdapterOverride(null);
  if (savedSecret === undefined) delete process.env.AUTH_JWT_SECRET;
  else process.env.AUTH_JWT_SECRET = savedSecret;
});

/** 口に渡ったコードの置き場(表に触らず、作った物を見るだけ) */
const stores: PhoneCodeStore[] = [];

/** 口の偽物。渡した操作だけを差し替える */
function setBackend(overrides: Partial<PhoneVerificationOperations> = {}) {
  const operations: PhoneVerificationOperations = {
    start: async () => ({ kind: "client" }),
    confirm: async ({ phoneNumber }) => ({
      phoneNumber,
      discard: async (input) => {
        assert.equal(input.isAppAccount, isAppAccount);
        calls.push("discard");
      },
    }),
    ...overrides,
  };
  backend.setPhoneVerificationAdapterOverride({
    isConfigured: () => ({ configured: true }),
    bind: (store) => {
      stores.push(store);
      return operations;
    },
  });
}
const throwing = (error: unknown) => async (): Promise<never> => {
  throw error;
};

const IP = "192.0.2.1";
const start = (phoneNumber: unknown = PHONE, ip: string | null = IP) => services.startPhoneVerification({ userId: "u1", input: { phoneNumber }, ip });
const TOKEN = { kind: "token", token: "secret-token" } as const;
const verify = (proof: unknown = TOKEN) => services.verifyPhone({ userId: "u1", input: { phoneNumber: PHONE, proof } });
const refusedWith = (status: number, message: string) => (error: unknown) => {
  assert.ok(error instanceof DomainError);
  assert.deepEqual([error.status, error.message], [status, message]);
  return true;
};

test("start: 空いている番号なら口の start の結果をそのまま返す(利用者・番号・IP を渡す)", async () => {
  const sent = { kind: "sent", challengeId: "c1", expiresAt: "2030-01-01T00:05:00.000Z", resendAt: "2030-01-01T00:01:00.000Z" } as const;
  const asked: unknown[] = [];
  setBackend({
    start: async (input) => {
      asked.push(input);
      return sent;
    },
  });
  assert.deepEqual(await start(), sent);
  // resendAt = 送る間隔の上限が空く時刻(ほかの上限の物ではない)
  assert.deepEqual(asked, [{ userId: "u1", phoneNumber: PHONE, ip: "192.0.2.1", resendAt: INTERVAL_RESET }]);
  assert.deepEqual(calls, ["available:u1"]);
});

test("start: 使われている番号は 409、形の誤りは 400。どちらも口を呼ばない", async () => {
  setBackend({ start: async () => assert.fail("the port was called") });
  await assert.rejects(start(USED), refusedWith(409, "この電話番号は既に使用されています"));
  await assert.rejects(start("09012345678"), refusedWith(400, texts.invalidNumber));
});

const SCOPES = ["interval", "number", "user", "ip"].map((name) => `phoneVerification.${name}`);
const scopesOf = (inputs: LimitInput[]) => inputs.map(({ key }) => key.scope);
const untilReset = (seconds: number) => new Date(Date.now() + seconds * 1000);
const noPort = () => setBackend({ start: async () => assert.fail("the port was called") });

test("start: 通る時は全部の上限を読んでから、間隔・番号・利用者・IP の順に 1 回ずつ数える", async () => {
  setBackend();
  await start();
  assert.deepEqual(scopesOf(peeked), SCOPES);
  assert.deepEqual(scopesOf(counted), SCOPES);
  assert.deepEqual(counted.map(({ rule }) => rule), [
    { window: "fixed", windowSeconds: 60, limit: 1 },
    { window: "fixed", windowSeconds: 86_400, limit: 5 },
    { window: "fixed", windowSeconds: 86_400, limit: 10 },
    { window: "fixed", windowSeconds: 3_600, limit: 100 },
  ]);
});

test("start: 送ってよい国でない番号は 400 で、番号の重なりも上限も見ず、口を呼ばない", async () => {
  noPort();
  for (const phoneNumber of ["+14155550100", "+8210000000", "+886900000000"]) {
    await assert.rejects(start(phoneNumber), refusedWith(400, texts.countryNotAllowed));
  }
  assert.deepEqual([calls, peeked, counted], [[], [], []]);
});

test("start: 使われている番号の 409 は利用者と IP の上限だけに数え、番号の上限は減らさない", async () => {
  noPort();
  await assert.rejects(start(USED), refusedWith(409, "この電話番号は既に使用されています"));
  assert.deepEqual(scopesOf(counted), ["phoneVerification.user", "phoneVerification.ip"]);
  assert.deepEqual(counted.map(({ rule }) => (typeof rule === "string" ? rule : rule.limit)), [10, 100]);

  // 同時の要求が上限まで数えていれば、使われているとは言わない
  limits.consume.set("phoneVerification.user", untilReset(270));
  await assert.rejects(start(USED), refusedWith(429, "続けて送信できません。約5分後にもう一度お試しください。"));
});

test("start: 上限に届いた後は、番号が使われているかを確かめずに 429", async () => {
  noPort();
  for (const scope of ["phoneVerification.user", "phoneVerification.ip"]) {
    limits.peek.clear();
    limits.peek.set(scope, untilReset(270));
    await assert.rejects(start(USED), refusedWith(429, "続けて送信できません。約5分後にもう一度お試しください。"));
  }
  assert.deepEqual([calls, counted], [[], []]);
});

test("start と verify: +810… は +81… にして、重複の確かめ・口・書き込みに渡す", async () => {
  const asked: string[] = [];
  setBackend({
    start: async ({ phoneNumber }) => {
      asked.push(phoneNumber);
      return { kind: "client" };
    },
  });
  await start("+8109012345678");
  await services.verifyPhone({ userId: "u1", input: { phoneNumber: "+8109012345678", proof: TOKEN } });
  assert.deepEqual(asked, [PHONE]);
  assert.ok(calls.includes(`write:u1:${PHONE}`));
});

test("start: どの上限も 1 つで断り(429)、何も数えず、口を呼ばない", async () => {
  noPort();
  for (const scope of SCOPES) {
    limits.peek.clear();
    limits.peek.set(scope, untilReset(270));
    await assert.rejects(start(), refusedWith(429, "続けて送信できません。約5分後にもう一度お試しください。"));
  }
  assert.deepEqual(counted, []);
});

test("start: 幾つもの上限が断る時は、一番長い待ち時間を言う", async () => {
  noPort();
  limits.peek.set("phoneVerification.interval", untilReset(30));
  limits.peek.set("phoneVerification.number", untilReset(3 * 3_600 - 60));
  limits.peek.set("phoneVerification.ip", untilReset(600));
  await assert.rejects(start(), refusedWith(429, "続けて送信できません。約3時間後にもう一度お試しください。"));
  assert.deepEqual(counted, []);
});

test("start: 読んだ後に同時の要求が先に数えた時も同じ文で断り、残りを数えず、口を呼ばない", async () => {
  noPort();
  for (const [index, scope] of SCOPES.entries()) {
    counted.length = 0;
    limits.consume.clear();
    limits.consume.set(scope, untilReset(270));
    await assert.rejects(start(), refusedWith(429, "続けて送信できません。約5分後にもう一度お試しください。"));
    assert.deepEqual(scopesOf(counted), SCOPES.slice(0, index + 1));
  }
});

test("start: IP が分からない時は IP の上限だけを飛ばす", async () => {
  setBackend();
  await start(PHONE, null);
  assert.deepEqual(scopesOf(peeked), SCOPES.slice(0, 3));
  assert.deepEqual(scopesOf(counted), SCOPES.slice(0, 3));
});

test("start: 数える鍵に番号・IP もその鍵の無い hash も入らず、+810… と +81… は同じ鍵になる", async () => {
  setBackend();
  await start();
  const identifiers = counted.map(({ key }) => key.identifier);
  const [interval, number, user, ip] = identifiers;
  assert.equal(interval, number);
  assert.equal(user, "u1");
  for (const identifier of [number, ip]) assert.match(identifier ?? "", /^[0-9a-f]{64}$/);
  for (const value of [PHONE, PHONE.slice(1), IP]) {
    assert.ok(!identifiers.some((identifier) => identifier.includes(value) || identifier === createHash("sha256").update(value).digest("hex")));
  }

  counted.length = 0;
  await start("+8109012345678");
  assert.equal(counted[1]?.key.identifier, number);
  counted.length = 0;
  await start("+819012345679");
  assert.notEqual(counted[1]?.key.identifier, number);
});

test("verify: token と code の証しを口に渡し、セッションの利用者に書いた後で片づける", async () => {
  const asked: PhoneVerificationConfirmInput[] = [];
  for (const proof of [TOKEN, { kind: "code", challengeId: "c1", code: "123456" }] as const) {
    calls.length = 0;
    setBackend({
      confirm: async (input) => {
        asked.push(input);
        return { phoneNumber: input.phoneNumber, discard: async () => void calls.push("discard") };
      },
    });
    assert.deepEqual(await verify(proof), { phoneNumber: PHONE, phoneVerifiedAt: VERIFIED_AT });
    assert.deepEqual(asked.at(-1), { userId: "u1", phoneNumber: PHONE, proof });
    assert.deepEqual(calls, [`write:u1:${PHONE}`, "discard"]);
  }
});

test("verify: 形の誤った証しは 400 で、口を呼ばない", async () => {
  setBackend({ confirm: async () => assert.fail("the port was called") });
  for (const proof of [undefined, { kind: "token" }, { kind: "token", token: " " }, { kind: "code", code: "1" }, { kind: "other", token: "t" }]) {
    await assert.rejects(services.verifyPhone({ userId: "u1", input: { phoneNumber: PHONE, proof } }), refusedWith(400, "入力内容が不正です"));
  }
});

test("口の名前つきの誤りは理由の文で断り、何も書かない", async () => {
  for (const reason of ["invalid", "expired", "mismatch", "exhausted"] as const) {
    setBackend({ confirm: throwing(new backend.PhoneVerificationRejectedError(reason)) });
    await assert.rejects(verify(), refusedWith(400, texts[reason]));
  }
  const limited = throwing(new backend.PhoneVerificationRateLimitedError(null));
  const unsupported = throwing(new backend.PhoneVerificationUnsupportedError("fake", "confirm(token)"));
  setBackend({ start: limited, confirm: limited });
  await assert.rejects(start(), refusedWith(429, texts.rateLimited));
  await assert.rejects(verify(), refusedWith(429, texts.rateLimited));
  setBackend({ start: unsupported, confirm: unsupported });
  await assert.rejects(start(), refusedWith(503, texts.unavailable));
  await assert.rejects(verify(), refusedWith(503, texts.unavailable));
  assert.deepEqual(warned.mock.calls[0]?.arguments[1], { implementation: "fake", operation: "confirm(token)" });
  assert.ok(!calls.some((call) => call.startsWith("write") || call === "discard"));
});

test("口にコードの置き場を渡す。番号・コードを残す hash は秘密を使い、送る上限の鍵とも重ならない", async () => {
  setBackend();
  await start();
  await verify();
  assert.equal(stores.length, 2);
  assert.equal(stores[0], stores[1]);
  const value = `number:${PHONE}`;
  const hashed = stores[0]?.digest(value) ?? "";
  assert.match(hashed, /^[0-9a-f]{64}$/);
  assert.notEqual(hashed, createHash("sha256").update(value).digest("hex"));
  assert.ok(!counted.some(({ key }) => key.identifier === hashed));
});

test("start: 口が送れない時は 503、番号を受け付けない時は 400", async () => {
  setBackend({ start: throwing(new backend.PhoneVerificationFailedError("unavailable")) });
  await assert.rejects(start(), refusedWith(503, texts.unavailable));
  setBackend({ start: throwing(new backend.PhoneVerificationFailedError("invalidNumber")) });
  await assert.rejects(start(), refusedWith(400, texts.invalidNumber));
});

test("none を選んでいれば、どちらも 503 で断る", async () => {
  backend.setPhoneVerificationAdapterOverride(createNoneAdapter<PhoneVerificationAdapter>("phoneVerification"));
  await assert.rejects(start(), refusedWith(503, texts.unavailable));
  await assert.rejects(verify(), refusedWith(503, texts.unavailable));
});

test("提供元の障害は断りにせず、操作と誤りの名前だけを持つ誤りで投げる", async () => {
  const outage = throwing(Object.assign(new Error(`failed for ${PHONE} secret-token`), { code: "provider/down" }));
  setBackend({ start: outage, confirm: outage });
  for (const [run, operation] of [[start, "start"], [verify, "confirm"]] as const) {
    await assert.rejects(run(), (error: unknown) => {
      assert.ok(error instanceof Error && !(error instanceof DomainError));
      assert.equal(error.message, `phone verification ${operation} failed: provider/down`);
      assert.equal(error.cause, undefined);
      return true;
    });
  }
});

test("verify: 書き込みが失敗しても片づけ、書き込みの誤りをそのまま投げる", async () => {
  setBackend();
  for (const writeError of [new DomainError("この電話番号は既に使用されています", { status: 409 }), new Error("db down")]) {
    calls.length = 0;
    state.writeError = writeError;
    await assert.rejects(verify(), (error: unknown) => error === writeError);
    assert.deepEqual(calls, [`write:u1:${PHONE}`, "discard"]);
  }
});

test("verify: 片づけの失敗は答えを変えず、番号・トークンを記録しない", async () => {
  setBackend({
    confirm: async ({ phoneNumber }) => ({ phoneNumber, discard: throwing(new Error(`failed for ${PHONE} secret-token`)) }),
  });
  assert.deepEqual(await verify(), { phoneNumber: PHONE, phoneVerifiedAt: VERIFIED_AT });
  const writeError = (state.writeError = new Error("db down"));
  await assert.rejects(verify(), (error: unknown) => error === writeError);
  assert.equal(warned.mock.callCount(), 2);
  assert.deepEqual(warned.mock.calls[0]?.arguments[1], { error: "Error" });
});
