// src/domains/core/auth/plugs/messages/loginAdded.ts
//
// ログインの方法を足した知らせ(D54 (5) D112: login を足したらほかの届け先へ知らせ、取り消しの道を示す)。
// 送り手: services/server/connections/addUse.ts(取引の後に送りっぱなし。失敗はログだけ、メールのある利用者だけ)。
// カテゴリー loginAdded(種別 security、利用者は止められない)。
// レイアウト: simple(D241)。心当たりがない場合の文は固定(D129)。お問い合わせ先は表の行(送り手が @/business の company.email を渡す。空なら表の行を出さない)

import { z } from "zod";

import { defineMessage } from "@/lib/messaging";

export const message = defineMessage({
  key: "auth.loginAdded",
  label: "ログインの方法の追加",
  // いつ送られるか(管理画面のシステム通知の一覧に出す、D247)
  description: "外部のアカウントでログインできるようにしたとき",
  category: "loginAdded",
  record: "meta",
  vars: z.object({
    /** 足した提供元の名前(LINE・X・Google …) */
    provider: z.string(),
    /** 足した時刻(表示用の文字列) */
    occurredAt: z.string(),
    /** お問い合わせ先のメールアドレス(@/business の company.email。空なら本文の行を出さない) */
    contactEmail: z.string(),
  }),
  varNames: {
    provider: { alias: "提供元", description: "ログインの方法として足した外部のアカウントの提供元(LINE など)" },
    occurredAt: { alias: "追加時刻", description: "足した時刻(表示用の字)" },
    contactEmail: { alias: "お問い合わせ先", description: "お問い合わせ先のメールアドレス(運営会社のメール。空なら行を出さない)" },
  },
  layout: "simple",
  values: {
    subject: "【重要】ログインの方法が追加されました",
    heading: "ログインの方法が追加されました",
    body: "ご利用のアカウントに、{{provider}} のアカウントでログインする方法が追加されました。\n\nお心当たりがない場合:\n第三者による不正な操作のおそれがあります。お手数ですが、下記のお問い合わせ先までご連絡ください。",
    details: [
      { key: "提供元", value: "{{provider}}" },
      { key: "追加時刻", value: "{{occurredAt}}" },
      { key: "お問い合わせ先", value: "{{contactEmail}}" },
    ],
  },
});
