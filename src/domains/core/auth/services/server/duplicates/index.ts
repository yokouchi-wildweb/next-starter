// src/domains/core/auth/services/server/duplicates/index.ts
// 重複の確かめの入口(同じメールの利用者とそのログインの手段)。本物の束: user の正規化したメールで引く口・身元の表・パスワードを持つ人(../reset)

// user の集約 userService は読まない: 節目の生成リスト経由で auth ↔ user の値の輪になる(末端のモジュールから読む)
import { listByNormalizedEmail } from "@/domains/core/user/services/server/finders/listByNormalizedEmail";
import { USER_REGISTERED_STATUSES } from "@/domains/core/user/constants";

import { identitiesOf } from "../identity/identityReads";
import { holderOfUser } from "../reset";
import { createFindAccountsByEmail } from "./findAccountsByEmail";

export const findAccountsByEmail = createFindAccountsByEmail({
  // 論理削除の行も読む(users_email_uq が数える行の全部)
  listUsers: (normalizedEmail, tx) => listByNormalizedEmail(normalizedEmail, tx),
  isRegistered: (status) => (USER_REGISTERED_STATUSES as readonly string[]).includes(status),
  // パスワードを持つ人 = 自前の資格 または 選んだ実装のメールとパスワードのアカウント、または以前の土台の人(再設定で決められる)。reset の holderOfUser、提供元を読む
  hasPassword: async (userId, tx) => Boolean(await holderOfUser(userId, tx)),
  issuersOf: async (userId, tx) => (await identitiesOf(userId, tx)).map((identity) => identity.issuer),
});

export type { AccountMeans, DuplicateCheckResult, DuplicateProvider, FindAccountsOptions } from "./findAccountsByEmail";
