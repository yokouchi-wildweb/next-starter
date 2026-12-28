// src/domains/core/user/plugs/messages/earlyRegistrationComplete.ts
//
// 事前登録の完了の知らせ(signupMode が earlyRegistration のとき)。送り手: services/server/registration/sendRegistrationCompleteMail.ts
// カテゴリー registrationComplete(種別 transactional、好みを見ない)。ボタンは無い。レイアウト: simple(D241)

import { z } from "zod";

import { defineMessage } from "@/lib/messaging";

export const message = defineMessage({
  key: "user.earlyRegistrationComplete",
  label: "事前登録の完了",
  // いつ送られるか(管理画面のシステム通知の一覧に出す、D247)
  description: "事前登録が済んだとき",
  category: "registrationComplete",
  vars: z.object({
    /** 表示名(無ければ空) */
    displayName: z.string(),
    /** サービスの短い名前(business.serviceNameShort) */
    serviceNameShort: z.string(),
  }),
  // vars の日本語の別名と説明(D133。{{別名}} でも {{鍵}} と同じ値で埋まる)
  varNames: {
    displayName: { alias: "表示名", description: "登録した人の表示名(無ければ空)" },
    serviceNameShort: { alias: "サービスの短い名前", description: "このサービスの短い名前(件名の頭など)" },
  },
  layout: "simple",
  values: {
    subject: "【{{serviceNameShort}}】事前登録が完了しました",
    heading: "事前登録が完了しました",
    body: "{{displayName}} 様\n\nこの度は、{{serviceNameShort}}の\n事前登録にお申し込みいただき、\n誠にありがとうございます。\n\nサービス開始時に改めてご案内いたします。\n今しばらくお待ちください。",
  },
});
