// src/domains/core/user/services/server/creation/console/loginAccount.ts
// 受け口 userLoginAccount(0〜1 個、上流は auth が差す)の項目を引く。管理画面の作成・デモの作成・復元がログインのアカウントを頼む所。
// user は auth を読まない(依存の向き auth → user、D3)。一覧は生成物 ../../../../extensions/userLoginAccount.ts

import { userLoginAccount } from "@/domains/core/user/extensions/userLoginAccount";
import type { UserLoginAccountItem } from "@/domains/core/user/types";
import { DomainError } from "@/lib/errors";

/** 差された項目。無ければ 500(ログインのアカウントを作れない構成) */
export function loginAccountItem(): UserLoginAccountItem {
  const entry = userLoginAccount[0];
  if (!entry) {
    throw new DomainError("ログインのアカウントを作れません(受け口 userLoginAccount に項目がありません)", { status: 500 });
  }
  return entry.plug;
}
