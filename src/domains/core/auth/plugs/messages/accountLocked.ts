// src/domains/core/auth/plugs/messages/accountLocked.ts
//
// アカウントの永続ロックの知らせ。送り手: services/server/localLogin.ts(送りっぱなし。失敗はログだけ)
// カテゴリー accountLocked(種別 security、利用者は止められない)。本文と vars を記録に残さない(record meta)。
// レイアウト: simple(D241)。発生時刻は表の行(心当たりがある場合の段落は無い、D130)

import { z } from "zod";

import { defineMessage } from "@/lib/messaging";

export const message = defineMessage({
  key: "auth.accountLocked",
  label: "アカウントのロック",
  // いつ送られるか(管理画面のシステム通知の一覧に出す、D247)
  description: "ログインに続けて失敗し、アカウントがロックされたとき",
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
  layout: "simple",
  values: {
    subject: "【重要】アカウントがセキュリティロックされました",
    heading: "アカウントがセキュリティロックされました",
    body: "ご利用のアカウントで連続したログイン失敗が検知されたため、安全のためアカウントを一時的にロックしました。\n\nお心当たりがない場合:\n第三者によるログイン試行の可能性があります。サポートまでご連絡のうえ、パスワード変更をご検討ください。",
    details: [
      { key: "発生時刻", value: "{{occurredAt}}" },
    ],
  },
});
