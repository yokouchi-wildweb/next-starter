// 生成物・編集不可: pnpm generate extensions が src/domains/core/user/extensionPoints.ts から生成する
// userLoginAccount: 差す側の <ドメイン>/plugs/userLoginAccount/<名前>.ts(x) か <名前>/index.ts(x)(lib は <lib>/plugs/…)の export const item(並びは<差す側>/<名前> の順、常に読む: gate.plugs を掛けず項目の enabled で閉じる)

import type { UserLoginAccountItem } from "@/domains/core/user/types";

import { item as userLoginAccount_auth_loginAccount } from "@/domains/core/auth/plugs/userLoginAccount/loginAccount";

export const userLoginAccount: { domain: string | null; name: string; requires: readonly string[]; plug: UserLoginAccountItem }[] = [
  { domain: "auth", name: "loginAccount", requires: [], plug: userLoginAccount_auth_loginAccount },
];
