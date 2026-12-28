// レイアウト「シンプル」の検査: 宣言(D241 の欄、管理者が選べ、本文が必須)・件名はメールを送る時だけ必須(D211)・要約・メールの描き方
// 実行: pnpm test src/domains/core/messaging/plugs/messagingLayouts/simple
import { test } from "node:test";
import assert from "node:assert/strict";

import { layoutValuesSchema, upgradeLayoutValues } from "@/lib/messaging";

import { render } from "@react-email/render";

import { MAIL_THEME_COLORS } from "@/lib/mail";

import { SimpleEmail } from "./SimpleEmail.default";
import { layout, visibleDetails } from "./layout";

const values = { subject: "新しい機能のお知らせ", body: "いつもご利用ありがとうございます。\n新しい機能を追加しました。" };

test("宣言: シンプル、管理者が選べ、本文が必須で画像・見出し・表・ボタンは任意", () => {
  assert.equal(layout.key, "simple");
  assert.deepEqual(Object.keys(layout.fields), ["subject", "image", "heading", "body", "details", "button"]);
  assert.equal(layout.adminSelectable, true);
  assert.equal(layoutValuesSchema(layout, { channels: ["email", "inApp"] }).safeParse(values).success, true);
  assert.equal(layoutValuesSchema(layout, { channels: ["email", "inApp"] }).safeParse({ subject: "s" }).success, false, "本文は必須");
});

test("要約: 題 = 件名 / 本文 = 本文 / 画像 = 画像 / 行き先 = ボタン", () => {
  assert.deepEqual(layout.summary({ ...values, image: "/a.png", button: { label: "見る", url: "/x" } }), {
    title: "新しい機能のお知らせ",
    body: values.body,
    image: "/a.png",
    link: { label: "見る", url: "/x" },
  });
});

test("件名(D211): メールを送らない時は任意・送る時は必須、無ければ要約の題は本文の頭(40 文字 + …)", () => {
  const { subject: _subject, ...withoutSubject } = values;
  assert.equal(layoutValuesSchema(layout, { channels: ["inApp"] }).safeParse(withoutSubject).success, true, "サービス内通知だけなら件名は任意");
  assert.equal(layoutValuesSchema(layout, { channels: ["inApp", "email"] }).safeParse(withoutSubject).success, false, "メールを送るなら件名が要る");
  assert.equal(layout.summary(values).title, values.subject, "件名があれば題は件名");
  assert.equal(layout.summary({ ...withoutSubject, body: `${"あ".repeat(45)}\n2 行目` }).title, `${"あ".repeat(40)}…`);
});

test("要約の題: 件名が無ければ見出し、見出しも無ければ本文の頭", () => {
  assert.equal(layout.summary({ heading: "見出し", body: "本文" }).title, "見出し");
  assert.equal(layout.summary({ subject: " ", heading: "見出し", body: "本文" }).title, "見出し");
  assert.equal(layout.summary({ body: "本文の頭" }).title, "本文の頭");
});

test("表: 値の空の行は出さない", () => {
  assert.deepEqual(visibleDetails({ details: [{ key: "日時", value: "1/1" }, { key: "IP", value: " " }] }), [{ key: "日時", value: "1/1" }]);
});

test("メール: 見出し(空なら件名)→ 本文 → 表 → ボタン(押せない時の URL つき)の順", async () => {
  const html = await render(
    <SimpleEmail
      values={{ ...values, heading: "大きな見出し", details: [{ key: "日時", value: "2026/1/1" }], button: { label: "見る", url: "https://app.test/x" } }}
      summary={layout.summary(values)}
      theme={MAIL_THEME_COLORS}
    />,
  );
  const order = ["大きな見出し", "新しい機能を追加しました", "2026/1/1", "見る", "ボタンが押せない場合"].map((text) => html.indexOf(text));
  assert.ok(order.every((at, i) => at >= 0 && (i === 0 || order[i - 1] < at)), html);
  const plain = await render(<SimpleEmail values={values} summary={layout.summary(values)} theme={MAIL_THEME_COLORS} />);
  assert.ok(plain.includes(values.subject) && !plain.includes("ボタンが押せない場合"));
});

test("版 2(D241): 版 1 の link はボタン(button)として読む", () => {
  assert.equal(layout.version, 2);
  assert.deepEqual(upgradeLayoutValues(layout, { body: "本文", link: { label: "見る", url: "/x" } }, 1), {
    values: { body: "本文", button: { label: "見る", url: "/x" } },
  });
});
