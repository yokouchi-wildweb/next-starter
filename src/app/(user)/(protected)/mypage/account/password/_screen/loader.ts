// src/app/(user)/(protected)/mypage/account/password/_screen/loader.ts
// /mypage/account/password(パスワード変更)の loader。上流所有。下流は編集せず、既定 Screen も差し替え Screen もこれを呼ぶ。
// 規則と差し替え手順: src/lib/screens/README.md §4
//
// 仕様: 範囲 (user)/(protected) の createLoader(access authenticated。未ログインは /login)。
// 項目 password が user の設定 account.editableItems に無ければ ACCOUNT_PATH(/mypage/account)へ redirect(レコードの取得より前)。
// 資格の要約(auth の getCredentialSummary)で画面の形を決める(資格の置き場で分けない):
// - パスワードを持つ(selfPasswordChange)+ メール有り → mode change と持ち方 holder(own = 今のパスワードを送る / provider = 口 authClient でログインし直す)
// - 持たない + メール有り → mode set(外部ログインだけの人がパスワードを足す)
// - メール無し → ACCOUNT_PATH(先に『メールを登録』。設定のルートもメールを要る)
// - メール + パスワードを使えない人(auth の判断 emailPasswordOpenFor: 設定 userEmailPassword が false の一般の利用者、D141)→ notFound(管理者はいつも開)
// 行き先は下の名前付きの定数(export しない)。fork が変える口は持たない: 別の行き先が要る fork は同じ guard の
// createLoader で自分の loader を書く(src/lib/screens/README.md §3)

import "server-only";

import { notFound, redirect } from "next/navigation";

import { getCredentialSummary, type PasswordHolderKind } from "@/domains/core/auth/services/server/credentialSummary";
import { emailPasswordOpenFor } from "@/domains/core/auth/services/server/emailPassword";
import { isAccountItemEditable } from "@/domains/core/user/utils/accountItems";
import { requireUserRecord } from "@/domains/core/user/services/server/userService";
import { createLoader } from "@/app/(user)/(protected)/guard";

/** レコードが無い(未ログイン)ときの行き先 */
const LOGIN_PATH = "/login";
/** 項目が一覧に無い・メール無しのときの行き先 */
const ACCOUNT_PATH = "/mypage/account";

export type MyPageAccountPasswordScreenData =
  | { mode: "set" }
  | {
      mode: "change";
      /** パスワードの持ち方(今のパスワードの確かめ方) */
      holder: PasswordHolderKind;
      /** 本人のメールアドレス */
      email: string;
    };

export const loadMyPageAccountPasswordScreen = createLoader({
  access: "authenticated",
  load: async ({ getUser }): Promise<MyPageAccountPasswordScreenData> => {
    const user = await getUser();
    if (!isAccountItemEditable("password")) {
      redirect(ACCOUNT_PATH);
    }
    const record = await requireUserRecord(user, LOGIN_PATH);
    if (!emailPasswordOpenFor(record.role)) {
      notFound();
    }
    if (!record.email) {
      redirect(ACCOUNT_PATH);
    }
    const summary = await getCredentialSummary(record.id);
    if (!summary) {
      redirect(LOGIN_PATH);
    }
    if (summary.selfPasswordChange && summary.passwordHolder) {
      return { mode: "change", holder: summary.passwordHolder, email: record.email };
    }
    return { mode: "set" };
  },
});
