// 移行 messaging:overrides-to-simple の変換の検査(純関数、DB なし)
// - 書き換えの無い時の新しい値が、今の連絡の定義(指令 23 の後)の values と同じ(凍結した旧い値と並べ方の誤りを捕まえる。後で足した見出しは除き、
//   後で文言を直した連絡は移行の時の値と比べる)
// - 形ごと: 本文の一部だけ書き換え = 本文の行 / 同じ鍵の欄 = 今の版で書き直し / 消えた欄だけ = 捨てる / 汎用のブロック = 段落の文
// 実行: pnpm test src/domains/core/messaging/scripts/migrations
import { test } from "node:test";
import assert from "node:assert/strict";

import { message as accountLocked } from "@/domains/core/auth/plugs/messages/accountLocked";
import { message as earlyRegistration } from "@/domains/core/auth/plugs/messages/earlyRegistration";
import { message as emailChange } from "@/domains/core/auth/plugs/messages/emailChange";
import { message as emailChanged } from "@/domains/core/auth/plugs/messages/emailChanged";
import { message as loginAdded } from "@/domains/core/auth/plugs/messages/loginAdded";
import { message as passwordChanged } from "@/domains/core/auth/plugs/messages/passwordChanged";
import { message as passwordReset } from "@/domains/core/auth/plugs/messages/passwordReset";
import { message as verification } from "@/domains/core/auth/plugs/messages/verification";
import { message as transferCheck } from "@/domains/core/bankTransferReview/plugs/messages/transferCheck";
import { message as earlyRegistrationComplete } from "@/domains/core/user/plugs/messages/earlyRegistrationComplete";
import { message as registrationComplete } from "@/domains/core/user/plugs/messages/registrationComplete";
import { message as expiredNotice } from "@/domains/core/wallet/plugs/messages/expiredNotice";
import { message as expiringNotice } from "@/domains/core/wallet/plugs/messages/expiringNotice";

import { RECIPES, SIMPLE_VERSION, convertOverrides, newCodeValues } from "./lib.overrides-to-simple";

const DEFINITIONS = [
  verification, earlyRegistration, emailChange, passwordReset, accountLocked, emailChanged, passwordChanged, loginAdded,
  registrationComplete, earlyRegistrationComplete, expiringNotice, expiredNotice, transferCheck,
];
/** 移行の後に定義を消した連絡(残高の変更の知らせ、D249)。手順 RECIPES は過去の移し替えの記録として凍ったまま持つ */
const REMOVED_KEYS = ["wallet.adjustmentNotice"];
/** 移行の後に定義の文言を直した連絡の、移行の時の values。手順 RECIPES の旧い文は凍ったままなので、今の定義ではなくこれと比べる */
const VALUES_AT_MIGRATION: Record<string, Record<string, unknown>> = {
  "auth.passwordReset": {
    subject: "パスワードのリセット",
    heading: "パスワードのリセット",
    body: "パスワードリセットのリクエストを受け付けました。\n\n以下のボタンをクリックして、新しいパスワードを設定してください。\n\nこのメールに心当たりがない場合は、無視してください。\nパスワードは変更されません。",
    button: { label: "パスワードをリセットする", url: "{{resetUrl}}" },
  },
};

test("14 本の手順(定義が残る 13 本): 書き換えの無い時の新しい値 = 連絡の定義の values(シンプル、後で文言を直した 1 本は移行の時の値)", () => {
  assert.deepEqual(Object.keys(RECIPES).sort(), [...DEFINITIONS.map((d) => d.key), ...REMOVED_KEYS].sort());
  for (const definition of DEFINITIONS) {
    assert.equal(definition.layout, "simple", definition.key);
    // 旧い形に見出しが無かった連絡(statement・notice)は、後で定義に件名と同じ見出しを足した(D244)。移行は見出しの行を作らないので見出しを除いて比べる
    const expected: Record<string, unknown> = { ...(VALUES_AT_MIGRATION[definition.key] ?? definition.values) };
    if (!("heading" in RECIPES[definition.key]!.old)) delete expected.heading;
    assert.deepEqual(newCodeValues(definition.key), expected, definition.key);
  }
});

test("本文の一部だけ書き換え: 本文の行を作り、旧い行を消す(他の部分は旧い既定の文)", () => {
  const result = convertOverrides([
    { messageKey: "user.earlyRegistrationComplete", fieldPath: "guide", layoutVersion: 1, value: "近日公開です。" },
  ]);
  assert.deepEqual(result.remove, [{ messageKey: "user.earlyRegistrationComplete", fieldPath: "guide" }]);
  assert.equal(result.insert.length, 1);
  const [row] = result.insert;
  assert.equal(row.fieldPath, "body");
  assert.equal(row.layoutVersion, SIMPLE_VERSION);
  assert.equal(row.value, "{{displayName}} 様\n\nこの度は、{{serviceNameShort}}の\n事前登録にお申し込みいただき、\n誠にありがとうございます。\n\n近日公開です。");
  assert.equal(row.codeValue, earlyRegistrationComplete.values.body);
  assert.deepEqual(result.dropped, []);
});

test("同じ鍵の欄(見出し・件名・表)は今の版で書き直す。お問い合わせ先の行を表に足す", () => {
  const result = convertOverrides([
    { messageKey: "user.registrationComplete", fieldPath: "heading", layoutVersion: 1, value: "ようこそ!" },
    { messageKey: "auth.passwordChanged", fieldPath: "details", layoutVersion: 1, value: [{ key: "日時", value: "{{occurredAt}}" }] },
  ]);
  assert.deepEqual(
    result.insert.map((row) => [row.messageKey, row.fieldPath, row.value]),
    [
      ["user.registrationComplete", "heading", "ようこそ!"],
      ["auth.passwordChanged", "details", [{ key: "日時", value: "{{occurredAt}}" }, { key: "お問い合わせ先", value: "{{contactEmail}}" }]],
    ],
  );
});

test("心当たりの書き換え: お問い合わせ先の行を本文から外す", () => {
  const result = convertOverrides([
    { messageKey: "auth.loginAdded", fieldPath: "notYou", layoutVersion: 1, value: "心当たりが無ければ:\nすぐご連絡ください。\nお問い合わせ先: {{contactEmail}}" },
  ]);
  assert.equal(result.insert[0].fieldPath, "body");
  assert.ok(String(result.insert[0].value).endsWith("心当たりが無ければ:\nすぐご連絡ください。"));
});

test("消えた欄だけの書き換え(プリヘッダー・札・決まり文句のまま)は捨てて出す。決まり文句と違う末尾は本文の末尾へ", () => {
  const dropped = convertOverrides([
    { messageKey: "wallet.expiringNotice", fieldPath: "preheader", layoutVersion: 1, value: "前の文" },
    { messageKey: "wallet.expiringNotice", fieldPath: "badge", layoutVersion: 1, value: "お知らせ" },
  ]);
  assert.deepEqual(dropped.insert, []);
  assert.deepEqual(dropped.dropped.map((row) => row.fieldPath), ["preheader", "badge"]);
  assert.equal(dropped.remove.length, 2);

  const footer = convertOverrides([{ messageKey: "wallet.expiredNotice", fieldPath: "footer", layoutVersion: 1, value: "窓口: 03-0000-0000" }]);
  assert.equal(footer.insert[0].fieldPath, "body");
  assert.ok(String(footer.insert[0].value).endsWith("\n\n窓口: 03-0000-0000"));
  assert.deepEqual(footer.dropped, []);
});

test("汎用のブロック: 段落の文を本文に、段落でないブロックは捨てて出す", () => {
  const result = convertOverrides([
    {
      messageKey: "wallet.adjustmentNotice",
      fieldPath: "blocks",
      layoutVersion: 1,
      value: [{ type: "paragraph", text: "残高: {{balance}}" }, { type: "divider" }],
    },
  ]);
  assert.deepEqual(result.insert.map((row) => [row.fieldPath, row.value]), [["body", "残高: {{balance}}"]]);
  assert.deepEqual(result.dropped.map((row) => row.reason), ["段落でないブロックは本文に移せない"]);
});

test("今の版の行と 14 本以外の行は触らない。同じ欄の今の版の行が在れば作らず conflicts", () => {
  const result = convertOverrides([
    { messageKey: "shop.orderShipped", fieldPath: "guide", layoutVersion: 1, value: "x" },
    { messageKey: "user.registrationComplete", fieldPath: "body", layoutVersion: SIMPLE_VERSION, value: "新しい画面で直した本文" },
    { messageKey: "user.registrationComplete", fieldPath: "thanks", layoutVersion: 1, value: "旧い画面で直したお礼" },
  ]);
  assert.deepEqual(result.insert, []);
  assert.deepEqual(result.conflicts, [{ messageKey: "user.registrationComplete", fieldPath: "body" }]);
  assert.deepEqual(result.remove, [{ messageKey: "user.registrationComplete", fieldPath: "thanks" }]);
});
