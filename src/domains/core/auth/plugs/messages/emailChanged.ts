// src/domains/core/auth/plugs/messages/emailChanged.ts
//
// メールアドレスが変更された知らせ(D81: 古いアドレスへ)。送り手: services/server/account(変更を使い切った後に送りっぱなし。失敗はログだけ)。
// 初めての登録(前のアドレスが無い)には送らない。新しいアドレスは本文に出さない(古いアドレスの持ち主が別人でも漏らさない)。
// カテゴリー emailChange(変更の流れの 1 つの出来事、止められない連絡 required)。記録は meta。
// レイアウト: simple(D241)。心当たりがない場合の文は固定(D129)。お問い合わせ先は表の行(送り手が @/business の company.email を渡す。空なら表の行を出さない)

import { z } from "zod";

import { defineMessage } from "@/lib/messaging";

export const message = defineMessage({
  key: "auth.emailChanged",
  label: "メールアドレスの変更の知らせ",
  // いつ送られるか(管理画面のシステム通知の一覧に出す、D247)
  description: "メールアドレスの変更が済んだとき(前のアドレスに届く)",
  category: "emailChange",
  required: true,
  record: "meta",
  vars: z.object({
    /** 変更した時刻(表示用の文字列) */
    occurredAt: z.string(),
    /** お問い合わせ先のメールアドレス(@/business の company.email。空なら本文の行を出さない) */
    contactEmail: z.string(),
  }),
  varNames: {
    occurredAt: { alias: "変更時刻", description: "メールアドレスを変更した時刻(表示用の字)" },
    contactEmail: { alias: "お問い合わせ先", description: "お問い合わせ先のメールアドレス(運営会社のメール。空なら行を出さない)" },
  },
  layout: "simple",
  values: {
    subject: "【重要】メールアドレスが変更されました",
    heading: "メールアドレスが変更されました",
    body: "ご利用のアカウントのメールアドレスが変更されました。今後のお知らせは新しいメールアドレスへ届きます。\n\nお心当たりがない場合:\n第三者による不正な操作のおそれがあります。お手数ですが、下記のお問い合わせ先までご連絡ください。",
    details: [
      { key: "変更時刻", value: "{{occurredAt}}" },
      { key: "お問い合わせ先", value: "{{contactEmail}}" },
    ],
  },
});
