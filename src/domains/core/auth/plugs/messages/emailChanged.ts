// src/domains/core/auth/plugs/messages/emailChanged.ts
//
// メールアドレスが変更された知らせ(D81: 古いアドレスへ)。送り手: services/server/account(変更を使い切った後に送りっぱなし。失敗はログだけ)。
// 初めての登録(前のアドレスが無い)には送らない。新しいアドレスは本文に出さない(古いアドレスの持ち主が別人でも漏らさない)。
// カテゴリー emailChange(変更の流れの 1 つの出来事、止められない連絡 required)。IP は個人の情報なので記録は meta。
// レイアウト: alert(セキュリティの知らせ)。ラベルと値の値が空の行(IP が分からない)は描かない

import { z } from "zod";

import { defineMessage } from "@/lib/messaging";

export const message = defineMessage({
  key: "auth.emailChanged",
  label: "メールアドレスの変更の知らせ",
  category: "emailChange",
  required: true,
  record: "meta",
  vars: z.object({
    /** 変更した時刻(表示用の文字列) */
    occurredAt: z.string(),
    /** アクセス元 IP(分からなければ空) */
    ip: z.string(),
  }),
  varNames: {
    occurredAt: { alias: "変更時刻", description: "メールアドレスを変更した時刻(表示用の字)" },
    ip: { alias: "アクセス元IP", description: "変更を確かめたアクセス元の IP(分からなければ空)" },
  },
  layout: "alert",
  values: {
    subject: "【重要】メールアドレスが変更されました",
    preheader: "メールアドレスが変更されました",
    heading: "メールアドレスが変更されました",
    explanation: "ご利用のアカウントのメールアドレスが変更されました。今後のお知らせは新しいメールアドレスへ届きます。",
    details: [
      { key: "変更時刻", value: "{{occurredAt}}" },
      { key: "アクセス元 IP", value: "{{ip}}" },
    ],
    notYou: "お心当たりがない場合:\n第三者がメールアドレスを変更した可能性があります。すぐにサポートまでご連絡ください。",
    ifYou: "お心当たりがある場合:\nこのメールへの対応は必要ありません。",
    footer: "このメールは自動送信されています。返信は受け付けておりません。",
  },
});
