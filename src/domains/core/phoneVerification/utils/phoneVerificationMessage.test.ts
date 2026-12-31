// src/domains/core/phoneVerification/utils/phoneVerificationMessage.test.ts
//
// 電話番号の確認の失敗 → 画面に出す文(通信なし)
// 実行: pnpm test src/domains/core/phoneVerification/utils/phoneVerificationMessage.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, test } from "node:test";
import assert from "node:assert/strict";

import { BackendNoneSelectedError } from "@/lib/backends";
import { HttpError } from "@/lib/errors";

let client: typeof import("@/lib/phoneVerificationBackend/client");
let message: (error: unknown) => string;
let texts: typeof import("../constants/texts").PHONE_VERIFICATION_TEXTS;
const FALLBACK = "代わりの文";

before(async () => {
  client = await import("@/lib/phoneVerificationBackend/client");
  const { phoneVerificationMessage } = await import("./phoneVerificationMessage");
  message = (error) => phoneVerificationMessage(error, FALLBACK);
  texts = (await import("../constants/texts")).PHONE_VERIFICATION_TEXTS;
});

test("自分の API の断り(400 番台・503)はサーバーの文、障害・応答なし・文の無い断りは代わりの文", () => {
  for (const status of [400, 401, 409, 429, 503]) assert.equal(message(new HttpError({ message: "サーバーの文", status })), "サーバーの文");
  for (const status of [500, 502, undefined]) assert.equal(message(new HttpError({ message: "サーバーの文", status })), FALLBACK);
  assert.equal(message(new HttpError({ message: "正規化の文", status: 404, isFallbackMessage: true })), FALLBACK);
});

test("画面の側の口の失敗は理由で表を引く。none・扱わない形は unavailable、知らない誤りは代わりの文", () => {
  for (const reason of ["invalid", "expired", "mismatch", "exhausted"] as const) {
    assert.equal(message(new client.PhoneVerificationRejectedError(reason)), texts[reason]);
  }
  for (const reason of ["invalidNumber", "humanCheckFailed", "unavailable", "network"] as const) {
    assert.equal(message(new client.PhoneVerificationFailedError(reason)), texts[reason]);
  }
  assert.equal(message(new client.PhoneVerificationRateLimitedError(null)), texts.rateLimited);
  assert.equal(message(new client.PhoneVerificationUnsupportedError("fake", "start(client)")), texts.unavailable);
  assert.equal(message(new BackendNoneSelectedError("phoneVerification", "client")), texts.unavailable);
  assert.equal(message(new Error("x")), FALLBACK);
});
