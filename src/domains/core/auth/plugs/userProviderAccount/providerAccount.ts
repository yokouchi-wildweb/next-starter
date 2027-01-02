// src/domains/core/auth/plugs/userProviderAccount/providerAccount.ts
// user の受け口 userProviderAccount(0〜1 個)の auth の項目: user の作成の道(管理者・管理画面の一般利用者・デモ・復元)が頼む自前のアカウントと、
// アカウントの種類と身元の読み(user は auth を読まない)。
// - linkLocalAccount: 作った行に、同じ取引で自前の身元・用途 login の許可・パスワードの資格を書く(subject = 作り手が決める値)
// - ゲスト・シードのデモ利用者は身元を持たない(D97)。読み: localAccountOf・loginIssuersOf
// - 以前の土台のアカウントだけを持つ論理削除済みの人の作り直し: formerAccountOf で見つけ、行を戻した後に giveOwnAccount で自前の資格を持たせる

import { deletedFormerAccountOf } from "@/domains/core/auth/services/server/identity/formerAccount";
import { giveOwnCredential } from "@/domains/core/auth/services/server/identity/ownCredential";
import { identityFor, loginIssuersOf } from "@/domains/core/auth/services/server/identity/identityReads";
import { linkLoginIdentity } from "@/domains/core/auth/services/server/identity/linkLoginIdentity";
import { upsertPasswordCredential } from "@/domains/core/auth/services/server/connections/store";
import type { UserProviderAccountItem } from "@/domains/core/user/types";
import { LOCAL_AUTH_ISSUER } from "@/lib/authBackend/server";

export const item: UserProviderAccountItem = {
  async linkLocalAccount({ userId, subject, passwordHash }, tx) {
    const identity = await linkLoginIdentity({ userId, issuer: LOCAL_AUTH_ISSUER, subject }, tx);
    await upsertPasswordCredential(identity.id, passwordHash, tx);
  },
  async localAccountOf(userId, tx) {
    const identity = await identityFor(userId, LOCAL_AUTH_ISSUER, tx);
    return identity ? { subject: identity.subject } : null;
  },
  async formerAccountOf(userId, tx) {
    const account = await deletedFormerAccountOf(userId, tx);
    return account ? { subject: account.subject } : null;
  },
  async giveOwnAccount({ userId, passwordHash }, tx) {
    await giveOwnCredential({ userId, hash: passwordHash, overwrite: true }, tx);
  },
  loginIssuersOf: (userIds) => loginIssuersOf(userIds),
};
