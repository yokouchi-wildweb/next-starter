// 生成物・編集不可: pnpm generate extensions が src/domains/core/user/extensionPoints.ts から生成する
// userProviderAccount: 差す側の <ドメイン>/plugs/userProviderAccount/<名前>.ts(x) か <名前>/index.ts(x)(lib は <lib>/plugs/…)の export const item(並びは<差す側>/<名前> の順、常に読む: gate.plugs を掛けず項目の enabled で閉じる)

import type { UserProviderAccountItem } from "@/domains/core/user/types";

import { item as userProviderAccount_auth_providerAccount } from "@/domains/core/auth/plugs/userProviderAccount/providerAccount";

export const userProviderAccount: { domain: string | null; name: string; requires: readonly string[]; plug: UserProviderAccountItem }[] = [
  { domain: "auth", name: "providerAccount", requires: [], plug: userProviderAccount_auth_providerAccount },
];
