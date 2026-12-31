// src/domains/core/auth/plugs/messages/loginLocked.ts
//
// 一般の利用者のアカウントの一時のロックの知らせ。送り手: services/server/lockout/notice.ts(続くロックの最初の 1 回だけ)。
// ロックが明けた後に届くことがあるので、「今止まっている」とは書かず、終わりの時刻を書く。
// カテゴリー accountLocked(種別 security、利用者は止められない)。レイアウト: simple(D241)

import { z } from "zod";

import { defineMessage } from "@/lib/messaging";

export const message = defineMessage({
  key: "auth.loginLocked",
  label: "ログインの一時的な制限",
  // いつ送られるか(管理画面のシステム通知の一覧に出す、D247)
  description: "一般の利用者のパスワードの間違いが続き、ログインを一時的に制限したとき(続けて制限されても最初の1回だけ)",
  category: "accountLocked",
  record: "meta",
  vars: z.object({
    /** ロックした時刻(表示用の文字列) */
    lockedAt: z.string(),
    /** ロックの長さ(分) */
    minutes: z.string(),
    /** ロックの終わり(表示用の文字列) */
    lockedUntil: z.string(),
  }),
  varNames: {
    lockedAt: { alias: "制限した時刻", description: "ログインを制限した時刻(表示用の字)" },
    minutes: { alias: "制限の分数", description: "制限の長さ(分)" },
    lockedUntil: { alias: "制限の終わり", description: "制限が終わる時刻(表示用の字)" },
  },
  layout: "simple",
  values: {
    subject: "【重要】ログインを一時的に制限しました",
    heading: "ログインを一時的に制限しました",
    body: "パスワードの間違いが続いたため、安全のためログインを一時的に制限しました。制限は下の「制限の終わり」までです。このメールが届いた時には、もう終わっていることがあります。\n\nパスワードをお忘れの場合は、ログイン画面からパスワードを再設定できます。再設定すると、制限中でもログインできるようになります。\n\nお心当たりがない場合:\n第三者がログインを試みた可能性があります。パスワードの再設定をおすすめします。",
    details: [
      { key: "制限した時刻", value: "{{lockedAt}}" },
      { key: "制限の長さ", value: "{{minutes}}分間" },
      { key: "制限の終わり", value: "{{lockedUntil}}" },
    ],
  },
});
