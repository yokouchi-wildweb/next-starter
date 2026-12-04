// src/domains/core/auth/services/server/identity/backfill/reading.test.ts
// 身元の表の埋め戻しの読み方(DB なし): users の 1 行 → 身元か作らない理由
// 実行: pnpm test src/domains/core/auth/services/server/identity/backfill/reading.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, test } from "node:test";
import assert from "node:assert/strict";

let reading: typeof import("./reading");
before(async () => {
  reading = await import("./reading");
});

const FIREBASE = "https://securetoken.google.com/demo-project";
const LINE = "https://access.line.me#provider=1650000000";
const BOTH = { firebase: FIREBASE, line: LINE };
const row = (provider_type: string, provider_uid: string | null, is_demo = false, bound_issuers: string[] = []) => ({ id: "u1", provider_type, provider_uid, is_demo, bound_issuers });

test("local・line(提供者の範囲つき)・Firebase の種類はそれぞれの発行元と uid", () => {
  assert.deepEqual(reading.identityOfUser(row("local", "loc-1"), BOTH), { issuer: "local", subject: "loc-1" });
  assert.deepEqual(reading.identityOfUser(row("line", "U123"), BOTH), { issuer: LINE, subject: "U123" });
  assert.deepEqual(reading.identityOfUser(row("email", "fb-1"), BOTH), { issuer: FIREBASE, subject: "fb-1" });
  assert.deepEqual(reading.identityOfUser(row("google.com", "fb-2"), BOTH), { issuer: FIREBASE, subject: "fb-2" });
});

test("身元を持たない利用者(デモ・custom・シミュレーター)は作らない", () => {
  assert.deepEqual(reading.identityOfUser(row("email", "fb-1", true), BOTH), { skip: "demo" });
  assert.deepEqual(reading.identityOfUser(row("custom", "demo-user-u001"), BOTH), { skip: "custom" });
  assert.deepEqual(reading.identityOfUser(row("local", "simulator:abc"), BOTH), { skip: "simulator" });
});

test("作れない行: Firebase の発行元が決まらない・uid が無い", () => {
  assert.deepEqual(reading.identityOfUser(row("email", "fb-1"), { firebase: null, line: LINE }), { skip: "no_issuer" });
  // LINE の提供者の ID が無い = LINE の身元の発行元が決まらない
  assert.deepEqual(reading.identityOfUser(row("line", "U123"), { firebase: FIREBASE, line: null }), { skip: "no_issuer" });
  assert.deepEqual(reading.identityOfUser(row("local", null), BOTH), { skip: "no_uid" });
  // local と line は Firebase の発行元が無くても作れる
  assert.deepEqual(reading.identityOfUser(row("local", "loc-1"), { firebase: null, line: null }), { issuer: "local", subject: "loc-1" });
});

test("新しい流れで作った行(提供元本来の身元を先に持つ)は Firebase の身元にしない・前の回に写した行は打ち直しでも写す", () => {
  const GOOGLE = "https://accounts.google.com";
  assert.deepEqual(reading.identityOfUser(row("google.com", "g-sub", false, [GOOGLE]), BOTH), { skip: "new_flow" });
  assert.deepEqual(reading.identityOfUser(row("twitter.com", "x-sub", false, ["https://x.com"]), BOTH), { skip: "new_flow" });
  assert.deepEqual(reading.identityOfUser(row("oidc", "o-sub", false, ["https://idp.example"]), BOTH), { skip: "new_flow" });
  // Firebase の発行元が決まらなくても、作れない行には数えない
  assert.deepEqual(reading.identityOfUser(row("oidc", "o-sub", false, ["https://idp.example"]), { firebase: null, line: LINE }), { skip: "new_flow" });
  // 新しい流れの LINE の行は写すはずの発行元と同じ = そのまま(挿入は何もしない)
  assert.deepEqual(reading.identityOfUser(row("line", "U123", false, [LINE]), BOTH), { issuer: LINE, subject: "U123" });
  // 前の回に写した Firebase の google.com の行(Google の身元の subject は rawId で別)
  assert.deepEqual(reading.identityOfUser(row("google.com", "fb-2", false, [FIREBASE]), BOTH), { issuer: FIREBASE, subject: "fb-2" });
});

test("身元の鍵の文字列は発行元と subject を分けて持つ", () => {
  assert.notEqual(reading.identityMapKey({ issuer: "a", subject: "bc" }), reading.identityMapKey({ issuer: "ab", subject: "c" }));
});
