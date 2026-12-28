// src/domains/core/auth/plugs/messages/passwordReset.ts
//
// パスワードの再設定のリンク。送り手: services/server/verificationLinks(kind reset、呼び手は services/server/reset の requestPasswordReset)。
// 止められない連絡(required)。リンクは秘密。レイアウト: simple(D241)

import { z } from "zod";

import { defineMessage, secretVar } from "@/lib/messaging";

export const message = defineMessage({
  key: "auth.passwordReset",
  label: "パスワードの再設定",
  // いつ送られるか(管理画面のシステム通知の一覧に出す、D247)
  description: "パスワードの再設定を頼んだとき",
  category: "passwordReset",
  required: true,
  record: "meta",
  vars: z.object({
    /** 再設定のリンク(/auth/continue?t=<値>&k=reset) */
    resetUrl: secretVar(z.string().url()),
  }),
  // vars の日本語の別名と説明(D133。{{別名}} でも {{鍵}} と同じ値で埋まる)
  varNames: {
    resetUrl: { alias: "リセットのURL", description: "パスワードを再設定するリンク(秘密)" },
  },
  layout: "simple",
  values: {
    subject: "パスワードのリセット",
    heading: "パスワードのリセット",
    body: "パスワードリセットのリクエストを受け付けました。\n\n以下のボタンをクリックして、新しいパスワードを設定してください。\n\nこのメールに心当たりがない場合は、無視してください。\nパスワードは変更されません。",
    button: { label: "パスワードをリセットする", url: "{{resetUrl}}" },
  },
});
