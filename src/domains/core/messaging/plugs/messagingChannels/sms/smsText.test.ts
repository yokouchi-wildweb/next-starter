// お知らせの SMS の文の検査(形・縮め方・上限に入らない時)
// 実行: pnpm test src/domains/core/messaging/plugs/messagingChannels/sms
import { test } from "node:test";
import assert from "node:assert/strict";

import { composeSmsText } from "./smsText";

const options = { serviceName: "テスト店", maxLength: 70 };
const url = "https://x.test/a";

test("【サービス名】短い本文(無ければ本文)+ 改行 + URL。空白と改行は 1 つの空白にそろえる", () => {
  assert.equal(composeSmsText({ body: "長い本文", shortBody: "予約は明日です", link: { url } }, options), `【テスト店】予約は明日です\n${url}`);
  assert.equal(composeSmsText({ body: " 1 行目\n\n2 行目 " }, options), "【テスト店】1 行目 2 行目");
  assert.equal(composeSmsText({ body: "本文" }, { ...options, serviceName: " " }), "本文");
});

test("上限を超えたら本文だけを縮め、URL は切らない。ちょうどは縮めない", () => {
  const text = composeSmsText({ body: "あ".repeat(200), link: { url } }, options);
  assert.equal(text.length, 70);
  assert.ok(text.startsWith("【テスト店】あ") && text.endsWith(`…\n${url}`));
  const exact = "あ".repeat(70 - "【テスト店】".length);
  assert.equal(composeSmsText({ body: exact }, options), `【テスト店】${exact}`);
});

test("長いサービス名は 20 字に縮め、本文の場所を残す", () => {
  const text = composeSmsText({ body: "予約は明日です" }, { ...options, serviceName: "と".repeat(50) });
  assert.equal(text, `【${"と".repeat(19)}…】予約は明日です`);
});

test("絵文字の途中で切らない", () => {
  const text = composeSmsText({ body: "👨‍👩‍👧".repeat(20) }, { ...options, serviceName: "" });
  assert.ok(text.length <= 70);
  assert.equal(text.replaceAll("👨‍👩‍👧", ""), "…");
});

test("URL だけで上限を超える・本文がほとんど入らない時は縮めず、上限を超えた文のまま返す(送る側が断る)", () => {
  for (const length of [30, 60, 200]) {
    const long = `https://x.test/${"a".repeat(length)}`;
    const text = composeSmsText({ body: "予約の時間が変わりました。ご確認ください", link: { url: long } }, options);
    assert.ok(text.endsWith(`\n${long}`));
    assert.equal(text.length > 70, length > 30, String(length));
  }
});
