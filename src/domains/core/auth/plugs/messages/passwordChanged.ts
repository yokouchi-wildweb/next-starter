// src/domains/core/auth/plugs/messages/passwordChanged.ts
//
// パスワードが変更された知らせ(D80: 再設定の後・マイページでの変更の後、同じ文)。送り手: services/server/reset と services/server/account(送りっぱなし。失敗はログだけ)。
// カテゴリー passwordReset(再設定の流れの 1 つの出来事、止められない連絡 required)。IP は個人の情報なので記録は meta。
// レイアウト: alert(セキュリティの知らせ)。ラベルと値の値が空の行(IP が分からない)は描かない

import { z } from "zod";

import { defineMessage } from "@/lib/messaging";

export const message = defineMessage({
  key: "auth.passwordChanged",
  label: "パスワードの変更",
  category: "passwordReset",
  required: true,
  record: "meta",
  vars: z.object({
    /** 変更した時刻(表示用の文字列) */
    occurredAt: z.string(),
    /** アクセス元 IP(分からなければ空) */
    ip: z.string(),
  }),
  varNames: {
    occurredAt: { alias: "変更時刻", description: "パスワードを変更した時刻(表示用の字)" },
    ip: { alias: "アクセス元IP", description: "変更したアクセス元の IP(分からなければ空)" },
  },
  layout: "alert",
  values: {
    subject: "【重要】パスワードが変更されました",
    preheader: "パスワードが変更されました",
    heading: "パスワードが変更されました",
    explanation: "パスワードが変更されました。ほかの端末のログインは解除されています。",
    details: [
      { key: "変更時刻", value: "{{occurredAt}}" },
      { key: "アクセス元 IP", value: "{{ip}}" },
    ],
    notYou: "お心当たりがない場合:\n第三者がパスワードを変更した可能性があります。すぐにパスワードの再設定を行い、サポートまでご連絡ください。",
    ifYou: "お心当たりがある場合:\nこのメールへの対応は必要ありません。",
    footer: "このメールは自動送信されています。返信は受け付けておりません。",
  },
});
