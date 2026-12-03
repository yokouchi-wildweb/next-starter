// src/domains/core/auth/services/server/duplicates/index.ts
// 重複の確かめの入口(同じメールの利用者とそのログインの手段)。本物の束: user の正規化したメールで引く口・身元の表

// user の集約 userService は読まない: 節目の生成リスト経由で auth ↔ user の値の輪になる(末端のモジュールから読む)
import { listActiveByNormalizedEmail } from "@/domains/core/user/services/server/finders/listActiveByNormalizedEmail";
import { USER_REGISTERED_STATUSES } from "@/domains/core/user/constants";

import { identitiesOf, localCredentialOf } from "../identity/identityReads";
import { createFindAccountsByEmail } from "./findAccountsByEmail";

export const findAccountsByEmail = createFindAccountsByEmail({
  listUsers: (normalizedEmail, tx) => listActiveByNormalizedEmail(normalizedEmail, tx),
  isRegistered: (status) => (USER_REGISTERED_STATUSES as readonly string[]).includes(status),
  hasPassword: async (userId, tx) => Boolean((await localCredentialOf(userId, tx))?.credential),
  issuersOf: async (userId, tx) => (await identitiesOf(userId, tx)).map((identity) => identity.issuer),
});

export type { AccountMeans, DuplicateCheckResult, DuplicateProvider, FindAccountsOptions } from "./findAccountsByEmail";
