// src/domains/core/auth/plugs/messages/verification.ts
//
// 会員登録のメールアドレスの確認(自前の確かめのリンク、開いた画面の『続ける』で確かめる D65)。送り手: services/server/verificationLinks(kind signup)。
// 止められない連絡(required): 認証の流れがこのメールに依る。リンクは秘密(本文を記録に残さない)。
// レイアウト: simple(D241。ボタンが押せない時の URL はボタンの部品が下に出す)

import { z } from "zod";

import { defineMessage, secretVar } from "@/lib/messaging";

export const message = defineMessage({
  key: "auth.verification",
  label: "会員登録のメールアドレスの確認",
  // いつ送られるか(管理画面のシステム通知の一覧に出す、D247)
  description: "新規登録でメールアドレスを入力したとき",
  category: "emailVerification",
  required: true,
  record: "meta",
  vars: z.object({
    /** 宛先のメールアドレス(本文に出す) */
    email: z.string(),
    /** 確かめのリンク(/auth/continue?t=<値>) */
    verificationUrl: secretVar(z.string().url()),
  }),
  // vars の日本語の別名と説明(D133。{{別名}} でも {{鍵}} と同じ値で埋まる)
  varNames: {
    email: { alias: "登録するメールアドレス", description: "会員登録で入力したメールアドレス" },
    verificationUrl: { alias: "確認のURL", description: "メールアドレスを確かめるリンク(秘密)" },
  },
  layout: "simple",
  values: {
    subject: "メールアドレスの確認",
    heading: "メールアドレスの確認",
    body: "{{email}} 宛に登録のリクエストを受け付けました。\n\n以下のボタンをクリックして、メールアドレスの確認を完了してください。\n\nこのメールに心当たりがない場合は、無視してください。",
    button: { label: "メールアドレスを確認する", url: "{{verificationUrl}}" },
  },
});
