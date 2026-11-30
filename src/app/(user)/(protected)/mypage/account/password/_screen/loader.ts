// src/app/(user)/(protected)/mypage/account/password/_screen/loader.ts
// /mypage/account/password(パスワード変更)の loader。上流所有。下流は編集せず、既定 Screen も差し替え Screen もこれを呼ぶ。
// 規則と差し替え手順: src/lib/screens/README.md §4
//
// 仕様: 範囲 (user)/(protected) の createLoader(access authenticated。未ログインは /login)。
// 項目 password が user の設定 account.editableItems に無ければ ACCOUNT_PATH(/mypage/account)へ redirect(レコードの取得より前)。
// パスワード変更は本人がマイページで変えられる資格の人のみ: 資格の要約(auth の getCredentialSummary)の selfPasswordChange が偽、
// またはメール未設定なら ACCOUNT_PATH(/mypage/account)へ redirect(providerType で分けない)。
// 行き先は下の名前付きの定数(export しない)。fork が変える口は持たない: 別の行き先が要る fork は同じ guard の
// createLoader で自分の loader を書く(src/lib/screens/README.md §3)

import "server-only";

import { redirect } from "next/navigation";

import { getCredentialSummary } from "@/domains/core/auth/services/server/credentialSummary";
import { isAccountItemEditable } from "@/domains/core/user/utils/accountItems";
import { requireUserRecord } from "@/domains/core/user/services/server/userService";
import { createLoader } from "@/app/(user)/(protected)/guard";

/** レコードが無い(未ログイン)ときの行き先 */
const LOGIN_PATH = "/login";
/** 項目が一覧に無い・パスワード変更の対象でない(本人が変えられる資格でない・メール無し)ときの行き先 */
const ACCOUNT_PATH = "/mypage/account";

export type MyPageAccountPasswordScreenData = {
  /** 本人のメールアドレス(パスワード変更の対象) */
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
    const summary = await getCredentialSummary(record.id);
    if (!summary?.selfPasswordChange || !record.email) {
      redirect(ACCOUNT_PATH);
    }
    return { email: record.email };
  },
});
