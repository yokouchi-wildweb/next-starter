// src/domains/core/auth/services/server/credentialStore.ts
//
// 口 auth の local の store(LocalCredentialStore)= users の providerType local の行。読み書きは user の公開の
// localCredentials だけを通す(行の持ち主は user)。呼び手の TX を受ける。
// - accountId = users.provider_uid(local の行は作る時に UUID)、passwordHash = local_password(ハッシュのまま)
// - disabled = 論理削除済み。状態(ban・ロック等)でのログインの可否はドメインの判定(localLogin)で、口では書かない
// - 名前は書かない(users.name は withUserNameGuard の道だけ)。displayName の変更は無視する
// - 行を作る・消すのは user の方針(作成の名前の守り・状態の履歴・監査)なので、S2 で設計するまで口からは扱わない

import type { LocalCredentialRecord, LocalCredentialStore } from "@/lib/authBackend/server";
import { AuthOperationUnsupportedError } from "@/lib/authBackend/server";
import type { User } from "@/domains/core/user/entities";
// user の集約 userService は読まない: 節目の生成リスト経由で auth ↔ user の値の輪になる(末端のモジュールから読む)
import { localCredentials } from "@/domains/core/user/services/server/localCredentials";
import type { DbTransaction } from "@/lib/crud/server";

function toRecord(user: User): LocalCredentialRecord {
  return {
    accountId: user.providerUid,
    email: user.email ?? "",
    passwordHash: user.localPassword ?? null,
    displayName: user.name ?? null,
    phoneNumber: user.phoneNumber ?? null,
    disabled: user.deletedAt != null,
  };
}

/** users の local の行の上の store。tx を渡せばその中で読み書きする */
export function createCredentialStore(tx?: DbTransaction): LocalCredentialStore {
  const rows = localCredentials;
  return {
    async findByEmail(email) {
      const user = await rows.findByEmail(email, tx);
      return user ? toRecord(user) : null;
    },
    async findById(accountId) {
      const user = await rows.findByProviderUid(accountId, tx);
      return user ? toRecord(user) : null;
    },
    async create() {
      throw new AuthOperationUnsupportedError("local", "createAccount (local accounts are created through userService)");
    },
    async update(accountId, patch) {
      await rows.update(
        accountId,
        {
          ...(patch.email !== undefined ? { email: patch.email } : {}),
          ...(patch.passwordHash !== undefined ? { localPasswordHash: patch.passwordHash } : {}),
          ...(patch.phoneNumber !== undefined ? { phoneNumber: patch.phoneNumber } : {}),
        },
        tx,
      );
    },
    async delete() {
      throw new AuthOperationUnsupportedError("local", "deleteAccount (local accounts are deleted through userService)");
    },
  };
}
