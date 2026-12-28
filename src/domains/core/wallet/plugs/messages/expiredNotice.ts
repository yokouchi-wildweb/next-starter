// src/domains/core/wallet/plugs/messages/expiredNotice.ts
//
// 失効の本通知(有効期限切れで残高を没収した後)。送り手: services/server/notification/sendExpiredNotices.ts(cron wallet-expiration-notice)
// 送るかは wallet の config(expiration[<通貨>].notice.expired)、送信チャンネルはカテゴリー、文面はここ。
// カテゴリー walletExpired(種別 transactional)。二重送信の鍵: wallet-expired:<履歴の id>
// レイアウト: simple(D241。サービス内通知・LINE は要約 = 件名と本文)

import { z } from "zod";

import { defineMessage } from "@/lib/messaging";

export const message = defineMessage({
  key: "wallet.expiredNotice",
  label: "残高の失効の知らせ",
  // いつ送られるか(管理画面のシステム通知の一覧に出す、D247)
  description: "残高の一部が有効期限で失効したとき",
  category: "walletExpired",
  vars: z.object({
    /** 通貨名(currency の label) */
    currencyLabel: z.string(),
    /** 失効した額(単位付き) */
    amount: z.string(),
    /** 失効処理日 */
    expiredOn: z.string(),
    /** 失効後の残高(単位付き) */
    balanceAfter: z.string(),
    /** 宛名(利用者の名前、無ければ「お客様」) */
    displayName: z.string(),
    /** サービスの短い名前(business.serviceNameShort) */
    serviceNameShort: z.string(),
  }),
  // vars の日本語の別名と説明(D133。{{別名}} でも {{鍵}} と同じ値で埋まる)
  varNames: {
    currencyLabel: { alias: "通貨名", description: "失効した残高の通貨の名前" },
    amount: { alias: "失効した額", description: "失効した額(単位つき)" },
    expiredOn: { alias: "失効日", description: "失効の処理をした日" },
    balanceAfter: { alias: "失効後の残高", description: "失効の後の残高(単位つき)" },
    displayName: { alias: "表示名", description: "受け取る人の宛名(名前が無ければ「お客様」)" },
    serviceNameShort: { alias: "サービスの短い名前", description: "このサービスの短い名前(件名の頭など)" },
  },
  layout: "simple",
  values: {
    subject: "{{currencyLabel}}が失効しました",
    heading: "{{currencyLabel}}が失効しました",
    body: "{{displayName}} 様\n\n有効期限切れにより {{amount}} が失効しました。\n失効後の残高: {{balanceAfter}}",
  },
});
