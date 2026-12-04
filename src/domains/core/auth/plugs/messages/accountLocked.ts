// src/domains/core/auth/plugs/messages/accountLocked.ts
//
// アカウントの永続ロックの知らせ。送り手: services/server/localLogin.ts(送りっぱなし。失敗はログだけ)
// カテゴリー accountLocked(種別 security、利用者は止められない)。本文と vars を記録に残さない(record meta)。
// レイアウト: alert(セキュリティの警告、messaging/plugs/messagingLayouts/alert)。心当たりの段落は最初の行を太字(心当たりがある場合の段落は無い、D130)

import { z } from "zod";

import { defineMessage } from "@/lib/messaging";

export const message = defineMessage({
  key: "auth.accountLocked",
  label: "アカウントのロック",
  category: "accountLocked",
  record: "meta",
  vars: z.object({
    /** 発生時刻(表示用の文字列) */
    occurredAt: z.string(),
  }),
  // vars の日本語の別名と説明(D133。{{別名}} でも {{鍵}} と同じ値で埋まる)
  varNames: {
    occurredAt: { alias: "発生時刻", description: "ロックした時刻(表示用の字)" },
  },
  layout: "alert",
  values: {
    subject: "【重要】アカウントがセキュリティロックされました",
    preheader: "アカウントがセキュリティロックされました",
    heading: "アカウントがセキュリティロックされました",
    explanation: "ご利用のアカウントで連続したログイン失敗が検知されたため、安全のためアカウントを一時的にロックしました。",
    details: [
      { key: "発生時刻", value: "{{occurredAt}}" },
    ],
    notYou: "お心当たりがない場合:\n第三者によるログイン試行の可能性があります。サポートまでご連絡のうえ、パスワード変更をご検討ください。",
    footer: "このメールは自動送信されています。返信は受け付けておりません。",
  },
});
