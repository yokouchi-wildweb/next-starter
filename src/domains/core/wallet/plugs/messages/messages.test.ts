// wallet の連絡 2 本(失効の予告・失効の本通知)の検査(残高の変更の知らせは廃止、D249):
// - メール: 件名と見える文面が前の送り方(config の copy を管理者のお知らせのメールに入れたもの)と同じ
// - inApp: レイアウトの要約(題 = 件名、本文 = 本文)。失効の 2 本は前の短い本文ではなくメールと同じ本文になる(指令 55、S6 まで)。
// - 送る口と同じくレイアウト simple(シンプル)の描き方で描く
// 実行: pnpm test src/domains/core/wallet/messages
import { test } from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { createElement } from "react";

import { render } from "@react-email/render";

import { MAIL_THEME_COLORS } from "@/lib/mail";


import { message as expiredNotice } from "./expiredNotice";
import { message as expiringNotice } from "./expiringNotice";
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

/** inAppの行の題と本文 = レイアウトの要約(送る口の inApp は要約から描く) */
function inAppOf(definition: { layout: string; values: Readonly<Record<string, unknown>> }, vars: Record<string, string>) {
  const summary = layouts[definition.layout]!.summary(fill(definition.values, vars) as Record<string, unknown>);
  return { title: summary.title, body: summary.body };
}

test("失効の予告: メールと inApp の文面が前と同じ", tier1Only, async () => {
  const vars = {
    currencyLabel: "コイン",
    amount: "1,000 コイン",
    expiresOn: "2026年12月1日",
    daysBefore: "7",
    displayName: "山田",
    serviceNameShort: "next-starter",
  };
  const drawn = await draw(expiringNotice, vars);
  assert.equal(drawn.subject, "コインの有効期限が近づいています");
  assert.equal(
    drawn.text,
    "コインの有効期限が近づいています 山田 様 1,000 コイン が 2026年12月1日 に有効期限を迎えます。 期限を過ぎた分は失効しますので、お早めにご利用ください。",
  );
  assert.deepEqual(inAppOf(expiringNotice, vars), {
    title: "コインの有効期限が近づいています",
    body: "山田 様\n\n1,000 コイン が 2026年12月1日 に有効期限を迎えます。\n期限を過ぎた分は失効しますので、お早めにご利用ください。",
  });
});

test("失効の本通知: メールと inApp の文面が前と同じ", tier1Only, async () => {
  const vars = {
    currencyLabel: "コイン",
    amount: "500 コイン",
    expiredOn: "2026年12月1日",
    balanceAfter: "300 コイン",
    displayName: "お客様",
    serviceNameShort: "next-starter",
  };
  const drawn = await draw(expiredNotice, vars);
  assert.equal(drawn.subject, "コインが失効しました");
  assert.equal(
    drawn.text,
    "コインが失効しました お客様 様 有効期限切れにより 500 コイン が失効しました。 失効後の残高: 300 コイン",
  );
  assert.deepEqual(inAppOf(expiredNotice, vars), {
    title: "コインが失効しました",
    body: "お客様 様\n\n有効期限切れにより 500 コイン が失効しました。\n失効後の残高: 300 コイン",
  });
});

test("カテゴリー: 失効の予告・失効はどちらも種別 transactional(失効の予告は利用者が止められない D207・D208)。送信チャンネルはカテゴリーから", () => {
  for (const definition of [expiringNotice, expiredNotice]) assert.equal(definition.required, undefined);
  assert.deepEqual(
    [expiringNotice, expiredNotice].map((definition) => {
      const category = categories[definition.category]!;
      return [definition.category, category.kind, [...category.channels]];
    }),
    [
      ["walletExpiring", "transactional", ["email", "inApp"]],
      ["walletExpired", "transactional", ["email", "inApp"]],
    ],
  );
});

test("レイアウト: 2 本ともシンプル(D241)", () => {
  assert.equal(expiringNotice.layout, "simple");
  assert.equal(expiredNotice.layout, "simple");
});

test("見出し(D244): 2 本とも件名と同じ文字の見出しを持つ(空にして件名の読み替えに頼らない)", () => {
  for (const definition of [expiringNotice, expiredNotice]) {
    assert.equal(definition.values.heading, definition.values.subject, definition.key);
  }
});

test("説明(D247): どれもいつ送られるかの説明(description)を持つ(管理画面のシステム通知の一覧に出す)", () => {
  for (const definition of [expiringNotice, expiredNotice]) {
    assert.ok(typeof definition.description === "string" && definition.description.trim() !== "", definition.key);
  }
});
