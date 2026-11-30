// src/domains/core/user/services/server/creation/console/providerAccount.ts
// 受け口 userProviderAccount(0〜1 個、上流は auth が差す)の項目を引く。管理画面の作成・デモの作成・復元が提供元のアカウントを頼む所。
// user は auth も提供元も読まない(依存の向き auth → user、D3)。一覧は生成物 ../../../../extensions/userProviderAccount.ts

import { userProviderAccount } from "@/domains/core/user/extensions/userProviderAccount";
import type { UserProviderAccountItem } from "@/domains/core/user/types";
import { DomainError } from "@/lib/errors";

/** 差された項目。無ければ 500(提供元のアカウントを作れない構成) */
export function providerAccountItem(): UserProviderAccountItem {
  const entry = userProviderAccount[0];
  if (!entry) {
    throw new DomainError("提供元のアカウントを作れません(受け口 userProviderAccount に項目がありません)", { status: 500 });
  }
  return entry.plug;
}
