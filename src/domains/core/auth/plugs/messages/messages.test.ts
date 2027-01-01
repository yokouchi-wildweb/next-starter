// auth のシステムの連絡(messages/<名前>.ts、レイアウト simple)の検査:
// - 件名と見える文面が前のテンプレート(createMailTemplate の auth/mail/*Email.tsx)と同じ(文面は前のテンプレートを描いて写した値。passwordReset だけは後で決めた文)
// - トークン入りのリンクは秘密の印(secretVar)、認証の流れが依る 4 本は required
// - 送る口と同じくレイアウトのメールの描き方(layoutEmails)で描く
// 実行: pnpm test src/domains/core/auth/messages
import { test } from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { createElement } from "react";

import { render } from "@react-email/render";

import { MAIL_THEME_COLORS } from "@/lib/mail";
import { listSecretVarKeys } from "@/lib/messaging";

import { message as accountLocked } from "./accountLocked";
import { message as earlyRegistration } from "./earlyRegistration";
import { message as emailChange } from "./emailChange";
import { message as emailChanged } from "./emailChanged";
import { message as loginAdded } from "./loginAdded";
import { message as loginLocked } from "./loginLocked";
import { message as passwordChanged } from "./passwordChanged";
import { message as passwordReset } from "./passwordReset";
import { message as verification } from "./verification";
import { messagingCategories } from "@/domains/core/messaging/extensions/messagingCategories";
import { messagingLayoutEmails } from "@/domains/core/messaging/extensions/messagingLayoutEmails";
import { messagingLayouts } from "@/domains/core/messaging/extensions/messagingLayouts";
import { keyedPlugs } from "@/domains/core/messaging/services/server/lists";
import { isTier1Repo } from "@/lib/forkOwnership/node.mjs";

// 生成の一覧を鍵で引く表に(検査は門番で絞らない全部の項目)
const categories = keyedPlugs(messagingCategories, (c) => c.key);
const layouts = keyedPlugs(messagingLayouts, (l) => l.key);
const layoutEmails = keyedPlugs(messagingLayoutEmails, (r) => r.layout);

// 描いた文面(レイアウトのメールの描き方 = 1 行スイッチを通した部品)を前の文面と比べる検査は Tier1 だけ:
// fork はレイアウトの描き方を <部品>.replace.tsx に差し替えてよい(変え方 1)。定義の値・カテゴリー・レイアウトの検査はどの段でも走る
const tier1Only = { skip: isTier1Repo(resolve(import.meta.dirname, "../../../../../..")) ? false : "fork は描き方を差し替えうるので、上流の描いた文面は見ない(Tier1 だけ)" };

/** {{鍵}} を差し込む(送る口と同じく、文字列の値だけ) */
function fill(value: unknown, vars: Record<string, string>): unknown {
  if (typeof value === "string") return value.replace(/\{\{\s*(\w+)\s*\}\}/g, (all, key: string) => vars[key] ?? all);
  if (Array.isArray(value)) return value.map((item) => fill(item, vars));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fill(v, vars)]));
  return value;
}

const ENTITIES: Record<string, string> = { "&nbsp;": " ", "&#x27;": "'", "&quot;": '"', "&amp;": "&" };

/** HTML → 見える文(タグ・head・コメントを除き、空白をまとめる) */
function visibleText(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(style|head)[\s\S]*?<\/\1>/g, "")
    .replace(/<br\s*\/?>/g, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#x27;|&quot;|&amp;/g, (m) => ENTITIES[m] ?? m)
    .replace(/[​-‏﻿͏ ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

async function draw(definition: { vars: { parse: (v: unknown) => unknown }; layout: string; values: Readonly<Record<string, unknown>> }, vars: Record<string, string>) {
  definition.vars.parse(vars);
  // 送る口と同じく、レイアウトのメールの描き方で描く(件名 = 要約の題)
  const layout = layouts[definition.layout]!;
  const values = fill(definition.values, vars) as Record<string, unknown>;
  const summary = layout.summary(values);
  const html = await render(createElement(layoutEmails[layout.key]!.Component as never, { values, summary, theme: MAIL_THEME_COLORS }));
  return { subject: summary.title, text: visibleText(html) };
}

const BUTTON_TAIL = "ボタンが押せない場合は、次の URL を開いてください。";

test("verification: 件名と文面が前のテンプレートと同じ(シンプルの形、D241)", tier1Only, async () => {
  const drawn = await draw(verification, { email: "a@x.test", verificationUrl: "https://x.test/v?oob=1" });
  assert.equal(drawn.subject, "メールアドレスの確認");
  assert.equal(
    drawn.text,
    `メールアドレスの確認 a@x.test 宛に登録のリクエストを受け付けました。 以下のボタンをクリックして、メールアドレスの確認を完了してください。 このメールに心当たりがない場合は、無視してください。 メールアドレスを確認する ${BUTTON_TAIL} https://x.test/v?oob=1`,
  );
});

test("earlyRegistration: 件名と文面が前のテンプレートと同じ", tier1Only, async () => {
  const drawn = await draw(earlyRegistration, {
    email: "a@x.test",
    verificationUrl: "https://x.test/v?oob=1",
    serviceNameShort: "next-starter",
  });
  assert.equal(drawn.subject, "【next-starter】事前登録のメールアドレス確認");
  assert.equal(
    drawn.text,
    `事前登録のメールアドレス確認 a@x.test 宛に事前登録のリクエストを受け付けました。 以下のボタンをクリックして、メールアドレスの確認を完了してください。 このメールに心当たりがない場合は、無視してください。 メールアドレスを確認する ${BUTTON_TAIL} https://x.test/v?oob=1`,
  );
});

test("passwordReset: 件名と文面", tier1Only, async () => {
  const drawn = await draw(passwordReset, { resetUrl: "https://x.test/r?oob=1" });
  assert.equal(drawn.subject, "パスワードの再設定");
  assert.equal(
    drawn.text,
    `パスワードの再設定 パスワードの再設定を受け付けました。 以下のボタンをクリックして、新しいパスワードを設定してください。 このメールに心当たりがない場合は、無視してください。 パスワードは変更されません。 パスワードを再設定する ${BUTTON_TAIL} https://x.test/r?oob=1`,
  );
});

test("emailChange: 件名と文面が前のテンプレートと同じ", tier1Only, async () => {
  const drawn = await draw(emailChange, { newEmail: "n@x.test", verificationUrl: "https://x.test/e?oob=1" });
  assert.equal(drawn.subject, "メールアドレス変更の確認");
  assert.equal(
    drawn.text,
    `メールアドレス変更の確認 メールアドレスを n@x.test に変更するリクエストを受け付けました。 以下のボタンをクリックして、メールアドレスの変更を完了してください。 このメールに心当たりがない場合は、無視してください。 メールアドレスは変更されません。 メールアドレスを変更する ${BUTTON_TAIL} https://x.test/e?oob=1`,
  );
});

test("accountLocked: 件名と文面(アクセス元 IP の行・心当たりがある場合の段落は無い、D130 D131)。自動送信の決まり文句は共通のフッターへ(本文に無い)", tier1Only, async () => {
  const drawn = await draw(accountLocked, { occurredAt: "2026/11/11 9:00:00" });
  assert.equal(drawn.subject, "【重要】アカウントがセキュリティロックされました");
  assert.equal(
    drawn.text,
    "アカウントがセキュリティロックされました ご利用のアカウントで連続したログイン失敗が検知されたため、安全のためアカウントを一時的にロックしました。 お心当たりがない場合: 第三者によるログイン試行の可能性があります。サポートまでご連絡のうえ、パスワード変更をご検討ください。 発生時刻 2026/11/11 9:00:00",
  );
});

test("loginLocked: 件名と文面。時刻・長さ・終わりを表に出し、再設定の道を書く", tier1Only, async () => {
  const drawn = await draw(loginLocked, { lockedAt: "2026/12/31 9:00:00", minutes: "1", lockedUntil: "2026/12/31 9:01:00" });
  assert.equal(drawn.subject, "【重要】ログインを一時的に制限しました");
  assert.equal(
    drawn.text,
    "ログインを一時的に制限しました パスワードの間違いが続いたため、安全のためログインを一時的に制限しました。制限は下の「制限の終わり」までです。このメールが届いた時には、もう終わっていることがあります。 パスワードをお忘れの場合は、ログイン画面からパスワードを再設定できます。再設定すると、制限中でもログインできるようになります。 お心当たりがない場合: 第三者がログインを試みた可能性があります。パスワードの再設定をおすすめします。 制限した時刻 2026/12/31 9:00:00 制限の長さ 1分間 制限の終わり 2026/12/31 9:01:00",
  );
});

const NOT_YOU = "お心当たりがない場合: 第三者による不正な操作のおそれがあります。お手数ですが、下記のお問い合わせ先までご連絡ください。";

test("セキュリティの知らせ 3 本: 心当たりがない場合 = 固定の文 + 表のお問い合わせ先(D129)、ある場合の段落・IP は無い(D130 D131)", tier1Only, async () => {
  const cases: Array<{ definition: typeof loginAdded | typeof passwordChanged | typeof emailChanged; vars: Record<string, string>; info: string }> = [
    { definition: loginAdded, vars: { provider: "LINE", occurredAt: "2026/12/04 9:00:00" }, info: "提供元 LINE 追加時刻 2026/12/04 9:00:00" },
    { definition: passwordChanged, vars: { occurredAt: "2026/12/04 9:00:00" }, info: "変更時刻 2026/12/04 9:00:00" },
    { definition: emailChanged, vars: { occurredAt: "2026/12/04 9:00:00" }, info: "変更時刻 2026/12/04 9:00:00" },
  ];
  for (const { definition, vars, info } of cases) {
    assert.equal("ip" in definition.vars.shape, false, definition.key);
    const withContact = await draw(definition, { ...vars, contactEmail: "support@example.com" });
    assert.ok(withContact.text.endsWith(`${NOT_YOU} ${info} お問い合わせ先 support@example.com`), `${definition.key}: ${withContact.text}`);
    // お問い合わせ先が空(business の company.email が未記入)なら表の行を出さない
    const noContact = await draw(definition, { ...vars, contactEmail: "" });
    assert.ok(noContact.text.endsWith(`${NOT_YOU} ${info}`), `${definition.key}: ${noContact.text}`);
  }
  assert.equal("ip" in accountLocked.vars.shape, false);
});

test("秘密の印・required・記録・カテゴリー: リンクの 4 本は required で種別 functional のカテゴリー、ロックの知らせは種別 security のカテゴリー", () => {
  assert.deepEqual(listSecretVarKeys(verification.vars), ["verificationUrl"]);
  assert.deepEqual(listSecretVarKeys(earlyRegistration.vars), ["verificationUrl"]);
  assert.deepEqual(listSecretVarKeys(passwordReset.vars), ["resetUrl"]);
  assert.deepEqual(listSecretVarKeys(emailChange.vars), ["verificationUrl"]);
  assert.deepEqual(listSecretVarKeys(accountLocked.vars), []);
  for (const definition of [verification, earlyRegistration, passwordReset, emailChange]) {
    assert.equal(definition.required, true, definition.key);
    assert.equal(categories[definition.category]?.kind, "functional", definition.key);
    assert.deepEqual(categories[definition.category]?.channels, ["email"]);
  }
  assert.equal(accountLocked.required, undefined);
  assert.equal(accountLocked.record, "meta");
  assert.equal(accountLocked.category, "accountLocked");
  assert.equal(loginLocked.required, undefined);
  assert.equal(loginLocked.category, "accountLocked");
  assert.equal(categories.accountLocked.kind, "security");
  assert.deepEqual(categories.accountLocked.channels, ["email"]);
  // 出来事の粒のカテゴリー(D79): 1 本ずつ別のカテゴリー
  assert.deepEqual(
    [verification, earlyRegistration, passwordReset, emailChange].map((definition) => definition.category),
    ["emailVerification", "earlyRegistration", "passwordReset", "emailChange"],
  );
});

test("レイアウト: 9 本ともシンプル(D241)", () => {
  for (const definition of [verification, earlyRegistration, passwordReset, emailChange, accountLocked, loginLocked, loginAdded, passwordChanged, emailChanged]) {
    assert.equal(definition.layout, "simple", definition.key);
  }
});

test("説明(D247): どれもいつ送られるかの説明(description)を持つ(管理画面のシステム通知の一覧に出す)", () => {
  for (const definition of [accountLocked, earlyRegistration, emailChange, emailChanged, loginAdded, loginLocked, passwordChanged, passwordReset, verification]) {
    assert.ok(typeof definition.description === "string" && definition.description.trim() !== "", definition.key);
  }
});
