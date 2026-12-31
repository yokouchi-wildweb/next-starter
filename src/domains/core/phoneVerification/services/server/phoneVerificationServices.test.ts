// src/domains/core/phoneVerification/services/server/phoneVerificationServices.test.ts
//
// 確認を始める startPhoneVerification と証しを照らす verifyPhone(DB・提供元なし。口は偽物、user の書き手と auth の判定も偽物)
// 実行: pnpm test src/domains/core/phoneVerification/services/server/phoneVerificationServices.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { after, before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

import { createNoneAdapter } from "@/lib/backends";
import { DomainError } from "@/lib/errors";
import type { PhoneVerificationAdapter, PhoneVerificationConfirmInput } from "@/lib/phoneVerificationBackend/server";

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
const isAppAccount = async () => false;
mock.module("@/domains/core/auth/services/server/identity", { namedExports: { isAppAccount } });

let backend: typeof import("@/lib/phoneVerificationBackend/server");
let services: typeof import("./index");
let texts: typeof import("../../constants/texts").PHONE_VERIFICATION_TEXTS;
const warned = mock.method(console, "warn", () => {});

before(async () => {
  backend = await import("@/lib/phoneVerificationBackend/server");
  services = await import("./index");
  texts = (await import("../../constants/texts")).PHONE_VERIFICATION_TEXTS;
});
beforeEach(() => {
  state.writeError = null;
  calls.length = 0;
  warned.mock.resetCalls();
});
after(() => backend.setPhoneVerificationAdapterOverride(null));

/** 口の偽物。渡した操作だけを差し替える */
function useBackend(overrides: Partial<PhoneVerificationAdapter> = {}) {
  backend.setPhoneVerificationAdapterOverride({
    isConfigured: () => ({ configured: true }),
    start: async () => ({ kind: "client" }),
    confirm: async ({ phoneNumber }) => ({
      phoneNumber,
      discard: async (input) => {
        assert.equal(input.isAppAccount, isAppAccount);
        calls.push("discard");
      },
    }),
    ...overrides,
  });
}
const throwing = (error: unknown) => async (): Promise<never> => {
  throw error;
};

const start = (phoneNumber: unknown = PHONE) => services.startPhoneVerification({ userId: "u1", input: { phoneNumber }, ip: "192.0.2.1" });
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
  useBackend({
    start: async (input) => {
      asked.push(input);
      return sent;
    },
  });
  assert.deepEqual(await start(), sent);
  assert.deepEqual(asked, [{ userId: "u1", phoneNumber: PHONE, ip: "192.0.2.1" }]);
  assert.deepEqual(calls, ["available:u1"]);
});

test("start: 使われている番号は 409、形の誤りは 400。どちらも口を呼ばない", async () => {
  useBackend({ start: async () => assert.fail("the port was called") });
  await assert.rejects(start(USED), refusedWith(409, "この電話番号は既に使用されています"));
  await assert.rejects(start("09012345678"), refusedWith(400, texts.invalidNumber));
});

test("verify: token と code の証しを口に渡し、セッションの利用者に書いた後で片づける", async () => {
  const asked: PhoneVerificationConfirmInput[] = [];
  for (const proof of [TOKEN, { kind: "code", challengeId: "c1", code: "123456" }] as const) {
    calls.length = 0;
    useBackend({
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
  useBackend({ confirm: async () => assert.fail("the port was called") });
  for (const proof of [undefined, { kind: "token" }, { kind: "token", token: " " }, { kind: "code", code: "1" }, { kind: "other", token: "t" }]) {
    await assert.rejects(services.verifyPhone({ userId: "u1", input: { phoneNumber: PHONE, proof } }), refusedWith(400, "入力内容が不正です"));
  }
});

test("口の名前つきの誤りは理由の文で断り、何も書かない", async () => {
  for (const reason of ["invalid", "expired", "mismatch"] as const) {
    useBackend({ confirm: throwing(new backend.PhoneVerificationRejectedError(reason)) });
    await assert.rejects(verify(), refusedWith(400, texts[reason]));
  }
  const limited = throwing(new backend.PhoneVerificationRateLimitedError(null));
  const unsupported = throwing(new backend.PhoneVerificationUnsupportedError("fake", "confirm(token)"));
  useBackend({ start: limited, confirm: limited });
  await assert.rejects(start(), refusedWith(429, texts.rateLimited));
  await assert.rejects(verify(), refusedWith(429, texts.rateLimited));
  useBackend({ start: unsupported, confirm: unsupported });
  await assert.rejects(start(), refusedWith(503, texts.unavailable));
  await assert.rejects(verify(), refusedWith(503, texts.unavailable));
  assert.deepEqual(warned.mock.calls[0]?.arguments[1], { implementation: "fake", operation: "confirm(token)" });
  assert.ok(!calls.some((call) => call.startsWith("write") || call === "discard"));
});

test("none を選んでいれば、どちらも 503 で断る", async () => {
  backend.setPhoneVerificationAdapterOverride(createNoneAdapter<PhoneVerificationAdapter>("phoneVerification"));
  await assert.rejects(start(), refusedWith(503, texts.unavailable));
  await assert.rejects(verify(), refusedWith(503, texts.unavailable));
});

test("提供元の障害は断りにせず、操作と誤りの名前だけを持つ誤りで投げる", async () => {
  const outage = throwing(Object.assign(new Error(`failed for ${PHONE} secret-token`), { code: "provider/down" }));
  useBackend({ start: outage, confirm: outage });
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
  useBackend();
  for (const writeError of [new DomainError("この電話番号は既に使用されています", { status: 409 }), new Error("db down")]) {
    calls.length = 0;
    state.writeError = writeError;
    await assert.rejects(verify(), (error: unknown) => error === writeError);
    assert.deepEqual(calls, [`write:u1:${PHONE}`, "discard"]);
  }
});

test("verify: 片づけの失敗は答えを変えず、番号・トークンを記録しない", async () => {
  useBackend({
    confirm: async ({ phoneNumber }) => ({ phoneNumber, discard: throwing(new Error(`failed for ${PHONE} secret-token`)) }),
  });
  assert.deepEqual(await verify(), { phoneNumber: PHONE, phoneVerifiedAt: VERIFIED_AT });
  const writeError = (state.writeError = new Error("db down"));
  await assert.rejects(verify(), (error: unknown) => error === writeError);
  assert.equal(warned.mock.callCount(), 2);
  assert.deepEqual(warned.mock.calls[0]?.arguments[1], { error: "Error" });
});
