// src/lib/phoneVerificationBackend/codeText.test.ts
// コードを送る文: 実際の文・長い名前の縮め方・1 通(70 字)に収まること。実行: pnpm test src/lib/phoneVerificationBackend/codeText.test.ts
import { before, test } from "node:test";
import assert from "node:assert/strict";

let text: typeof import("./codeText");
let config: typeof import("./config");
before(async () => {
  text = await import("./codeText");
  config = await import("./config");
});

const REST = "認証コード: 012345\n5分間有効です。他の人に教えないでください。";
const CODE = "012345";

test("名前・コード・期限が入り、電話番号と URL は入らない", () => {
  const body = text.composePhoneCodeText("サンプル", CODE);
  assert.equal(body, `【サンプル】${REST}`);
  assert.doesNotMatch(body, /https?:|www\.|\+\d|\d{7,}/);
  assert.equal(text.composePhoneCodeText("  ", CODE), REST);
  assert.equal(text.composePhoneCodeText(" My\n Shop ", CODE), `【My Shop】${REST}`);
});

test("設定の名前を使う", () => {
  assert.equal(text.phoneCodeText(CODE), text.composePhoneCodeText(config.phoneVerificationBackendConfig.serviceName, CODE));
});

test("ちょうど収まる名前はそのまま、1 字でも長ければ … で縮め、どちらも 70 字", () => {
  const exact = "あ".repeat(32);
  assert.equal(text.composePhoneCodeText(exact, CODE), `【${exact}】${REST}`);
  assert.equal(text.composePhoneCodeText(exact, CODE).length, 70);
  const cut = text.composePhoneCodeText(`${exact}い`, CODE);
  assert.equal(cut, `【${"あ".repeat(31)}…】${REST}`);
  assert.equal(cut.length, 70);
});

test("絵文字の途中で切らない", () => {
  const family = "👨‍👩‍👧"; // 1 つの絵文字で 8 単位
  assert.equal(text.composePhoneCodeText(`${"あ".repeat(30)}😀😀`, CODE), `【${"あ".repeat(30)}…】${REST}`);
  assert.equal(text.composePhoneCodeText(`${"あ".repeat(25)}${family}い`, CODE), `【${"あ".repeat(25)}…】${REST}`);
  assert.equal(text.composePhoneCodeText(family.repeat(9), CODE), `【${family.repeat(3)}…】${REST}`);
});
