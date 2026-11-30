// src/domains/core/auth/plugs/userProviderAccount/providerAccount.ts
// user の受け口 userProviderAccount(0〜1 個)の auth の項目: 管理画面の一般利用者・デモの一般利用者の作成と復元が頼む提供元のアカウント。
// 口 auth(getAuthOperations)を通す(Firebase Admin を直に呼ばない)。文言と状態は今までの user の作成の道と同じ:
// 作成の同じメール 409・ほか 500、復元のパスワードの書き込みの失敗 500

import { getAuthOperations, rethrowIfNotConfigured } from "@/domains/core/auth/services/server/authPort";
import { createProviderAccount, removeProviderAccountQuietly } from "@/domains/core/auth/services/server/identity/createProviderAccount";
import type { UserProviderAccountItem } from "@/domains/core/user/types";
import { DomainError } from "@/lib/errors";

export const item: UserProviderAccountItem = {
  create: (input) => createProviderAccount(input),
  remove: (account) => removeProviderAccountQuietly(account),
  async setPassword({ providerType, providerUid, password, displayName }) {
    // 自前の行のハッシュは user が行に書く(提供元の側に別のアカウントは無い)
    if (providerType === "local") return;
    try {
      await getAuthOperations().updateAccount(providerUid, { password, displayName: displayName || undefined });
    } catch (error) {
      rethrowIfNotConfigured(error);
      throw new DomainError("Firebase認証情報の更新に失敗しました", { status: 500 });
    }
  },
};
