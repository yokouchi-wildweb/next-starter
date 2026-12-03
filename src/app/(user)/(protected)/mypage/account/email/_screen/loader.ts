// src/app/(user)/(protected)/mypage/account/email/_screen/loader.ts
// /mypage/account/email(メールアドレスの変更・メールの無い人の登録)の loader。上流所有。下流は編集せず、既定 Screen も差し替え Screen もこれを呼ぶ。
// 規則と差し替え手順: src/lib/screens/README.md §4
//
// 仕様: 範囲 (user)/(protected) の createLoader(access authenticated。未ログインは /login)。項目 email が user の設定 account.editableItems に無ければ ACCOUNT_PATH(/mypage/account)へ redirect(レコードの取得より前)。
// 本人の現在のメールアドレスを返す。

import "server-only";

import { redirect } from "next/navigation";

import { isAccountItemEditable } from "@/domains/core/user/utils/accountItems";
import { requireUserRecord } from "@/domains/core/user/services/server/userService";
import { createLoader } from "@/app/(user)/(protected)/guard";

/** 項目が変えられる一覧に無いときの行き先 */
const ACCOUNT_PATH = "/mypage/account";

export type MyPageAccountEmailScreenData = {
  /** 現在のメールアドレス(未設定なら null) */
  email: string | null;
};

export const loadMyPageAccountEmailScreen = createLoader({
  access: "authenticated",
  load: async ({ getUser }): Promise<MyPageAccountEmailScreenData> => {
    const user = await getUser();
    if (!isAccountItemEditable("email")) {
      redirect(ACCOUNT_PATH);
    }
    const record = await requireUserRecord(user, "/login");
    return { email: record.email };
  },
});
