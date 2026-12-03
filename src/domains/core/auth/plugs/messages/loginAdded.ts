// src/domains/core/auth/plugs/messages/loginAdded.ts
//
// ログインの方法を足した知らせ(D54 (5) D112: login を足したらほかの届け先へ知らせ、取り消しの道を示す)。
// 送り手: services/server/connections/addUse.ts(取引の後に送りっぱなし。失敗はログだけ、メールのある利用者だけ)。
// カテゴリー loginAdded(種別 security、利用者は止められない)。レイアウト: alert

import { z } from "zod";

import { defineMessage } from "@/lib/messaging";

export const message = defineMessage({
  key: "auth.loginAdded",
  label: "ログインの方法の追加",
  category: "loginAdded",
  record: "meta",
  vars: z.object({
    /** 足した提供元の名前(LINE・X・Google …) */
    provider: z.string(),
    /** 足した時刻(表示用の文字列) */
    occurredAt: z.string(),
  }),
  varNames: {
    provider: { alias: "提供元", description: "ログインの方法として足した外部のアカウントの提供元(LINE など)" },
    occurredAt: { alias: "追加時刻", description: "足した時刻(表示用の字)" },
  },
  layout: "alert",
  values: {
    subject: "【重要】ログインの方法が追加されました",
    preheader: "ログインの方法が追加されました",
    heading: "ログインの方法が追加されました",
    explanation: "ご利用のアカウントに、{{provider}} のアカウントでログインする方法が追加されました。",
    details: [
      { key: "提供元", value: "{{provider}}" },
      { key: "追加時刻", value: "{{occurredAt}}" },
    ],
    notYou: "お心当たりがない場合:\nログインしてアカウントの設定からこの方法を外し、パスワードの変更をご検討ください。",
    ifYou: "お心当たりがある場合:\nこのメールへの対応は必要ありません。",
    footer: "このメールは自動送信されています。返信は受け付けておりません。",
  },
});
