// src/domains/core/auth/services/server/identity/backfill/reading.test.ts
// 身元の表の埋め戻しの読み方(DB なし): users の 1 行 → 身元か作らない理由
// 実行: pnpm test src/domains/core/auth/services/server/identity/backfill/reading.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, test } from "node:test";
import assert from "node:assert/strict";

let reading: typeof import("./reading");
let issuers: typeof import("../issuerReading");
before(async () => {
  reading = await import("./reading");
  issuers = await import("../issuerReading");
});

const FIREBASE = "https://securetoken.google.com/demo-project";
const row = (provider_type: string, provider_uid: string | null, is_demo = false) => ({ id: "u1", provider_type, provider_uid, is_demo });

test("local・line・Firebase の種類はそれぞれの発行元と uid", () => {
  assert.deepEqual(reading.identityOfUser(row("local", "loc-1"), FIREBASE), { issuer: "local", subject: "loc-1" });
  assert.deepEqual(reading.identityOfUser(row("line", "U123"), FIREBASE), { issuer: issuers.LINE_ISSUER, subject: "U123" });
  assert.deepEqual(reading.identityOfUser(row("email", "fb-1"), FIREBASE), { issuer: FIREBASE, subject: "fb-1" });
  assert.deepEqual(reading.identityOfUser(row("google.com", "fb-2"), FIREBASE), { issuer: FIREBASE, subject: "fb-2" });
});

test("身元を持たない利用者(デモ・custom・シミュレーター)は作らない", () => {
  assert.deepEqual(reading.identityOfUser(row("email", "fb-1", true), FIREBASE), { skip: "demo" });
  assert.deepEqual(reading.identityOfUser(row("custom", "demo-user-u001"), FIREBASE), { skip: "custom" });
  assert.deepEqual(reading.identityOfUser(row("local", "simulator:abc"), FIREBASE), { skip: "simulator" });
});

test("作れない行: Firebase の発行元が決まらない・uid が無い", () => {
  assert.deepEqual(reading.identityOfUser(row("email", "fb-1"), null), { skip: "no_issuer" });
  assert.deepEqual(reading.identityOfUser(row("local", null), FIREBASE), { skip: "no_uid" });
  // local と line は Firebase の発行元が無くても作れる
  assert.deepEqual(reading.identityOfUser(row("local", "loc-1"), null), { issuer: "local", subject: "loc-1" });
});

test("身元の鍵の文字列は発行元と subject を分けて持つ", () => {
  assert.notEqual(reading.identityMapKey({ issuer: "a", subject: "bc" }), reading.identityMapKey({ issuer: "ab", subject: "c" }));
});
