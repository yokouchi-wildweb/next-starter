// src/domains/core/auth/plugs/messages/emailChange.ts
//
// メールアドレスの変更・登録の確認(新しいアドレスへ送る、D81)。送り手: services/server/verificationLinks(kind email_change、呼び手 account/emailChange.ts)
// 止められない連絡(required)。リンクは秘密。レイアウト: simple(D241)

import { z } from "zod";

import { defineMessage, secretVar } from "@/lib/messaging";

export const message = defineMessage({
  key: "auth.emailChange",
  label: "メールアドレスの変更の確認",
  // いつ送られるか(管理画面のシステム通知の一覧に出す、D247)
  description: "メールアドレスの変更を申し込んだとき(新しいアドレスに届く)",
  category: "emailChange",
  required: true,
  record: "meta",
  vars: z.object({
    /** 変更後のメールアドレス(本文に出す) */
    newEmail: z.string(),
    /** 変更の確認のリンク(確かめのリンクの値入り、開いた画面の『続ける』で切り替わる) */
    verificationUrl: secretVar(z.string().url()),
  }),
  // vars の日本語の別名と説明(D133。{{別名}} でも {{鍵}} と同じ値で埋まる)
  varNames: {
    newEmail: { alias: "新しいメールアドレス", description: "変更後のメールアドレス" },
    verificationUrl: { alias: "変更の確認のURL", description: "メールアドレスの変更を確かめるリンク(秘密)" },
  },
  layout: "simple",
  values: {
    subject: "メールアドレス変更の確認",
    heading: "メールアドレス変更の確認",
    body: "メールアドレスを {{newEmail}} に変更するリクエストを受け付けました。\n\n以下のボタンをクリックして、メールアドレスの変更を完了してください。\n\nこのメールに心当たりがない場合は、無視してください。\nメールアドレスは変更されません。",
    button: { label: "メールアドレスを変更する", url: "{{verificationUrl}}" },
  },
});
