// src/domains/core/auth/plugs/messages/passwordChanged.ts
//
// パスワードが変更された知らせ(D80: 再設定の後・マイページでの変更の後、同じ文)。送り手: services/server/reset と services/server/account(送りっぱなし。失敗はログだけ)。
// カテゴリー passwordReset(再設定の流れの 1 つの出来事、止められない連絡 required)。記録は meta。
// レイアウト: simple(D241)。心当たりがない場合の文は固定(D129)。お問い合わせ先は表の行(送り手が @/business の company.email を渡す。空なら表の行を出さない)

import { z } from "zod";

import { defineMessage } from "@/lib/messaging";

export const message = defineMessage({
  key: "auth.passwordChanged",
  label: "パスワードの変更",
  // いつ送られるか(管理画面のシステム通知の一覧に出す、D247)
  description: "パスワードを変えたとき",
  category: "passwordReset",
  required: true,
  record: "meta",
  vars: z.object({
    /** 変更した時刻(表示用の文字列) */
    occurredAt: z.string(),
    /** お問い合わせ先のメールアドレス(@/business の company.email。空なら本文の行を出さない) */
    contactEmail: z.string(),
  }),
  varNames: {
    occurredAt: { alias: "変更時刻", description: "パスワードを変更した時刻(表示用の字)" },
    contactEmail: { alias: "お問い合わせ先", description: "お問い合わせ先のメールアドレス(運営会社のメール。空なら行を出さない)" },
  },
  layout: "simple",
  values: {
    subject: "【重要】パスワードが変更されました",
    heading: "パスワードが変更されました",
    body: "パスワードが変更されました。ほかの端末のログインは解除されています。\n\nお心当たりがない場合:\n第三者による不正な操作のおそれがあります。お手数ですが、下記のお問い合わせ先までご連絡ください。",
    details: [
      { key: "変更時刻", value: "{{occurredAt}}" },
      { key: "お問い合わせ先", value: "{{contactEmail}}" },
    ],
  },
});
