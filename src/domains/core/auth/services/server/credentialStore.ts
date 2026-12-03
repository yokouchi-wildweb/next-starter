// src/domains/core/auth/services/server/credentialStore.ts
//
// 口 auth の local の store(LocalCredentialStore)= 自前の身元(auth_identities の発行元 "local")とパスワードの資格
// (auth_password_credentials)の上の store(02-6: users の古い列 provider_uid・local_password は読まない)。呼び手の TX を受ける。
// - accountId = 自前の身元の subject(今の作り手が users.provider_uid に書くのと同じ値)、passwordHash = 資格のハッシュ(ハッシュのまま)
// - メールで引く: user の末端のファインダー listActiveByEmail(同じメールの行の全部)→ 自前の身元を持つ最初の行(findLocalUserByEmail)
// - 利用者の行(メール・電話・論理削除)は user の末端のファインダー findIdentityUser で読む
// - ハッシュを書く = 資格の行と users.local_password(D29: 古い列は 02-10 まで書き続ける。user の localCredentials)の両方
// - disabled = 論理削除済み。状態(ban・ロック等)でのログインの可否はドメインの判定(localLogin)で、口では書かない
// - 名前は書かない(users.name は withUserNameGuard の道だけ)。displayName の変更は無視する
// - 行を作る・消すのは user の方針(作成の名前の守り・状態の履歴・監査)なので、口からは扱わない

import type { LocalCredentialRecord, LocalCredentialStore } from "@/lib/authBackend/server";
import { AuthOperationUnsupportedError, LOCAL_AUTH_ISSUER } from "@/lib/authBackend/server";
import type { User } from "@/domains/core/user/entities";
// user の集約 userService は読まない: 節目の生成リスト経由で auth ↔ user の値の輪になる(末端のモジュールから読む)
import { listActiveByEmail } from "@/domains/core/user/services/server/finders/listActiveByEmail";
import { findIdentityUser } from "@/domains/core/user/services/server/finders/findIdentityUser";
import { localCredentials } from "@/domains/core/user/services/server/localCredentials";
import type { DbTransaction } from "@/lib/crud/server";

import {
  findIdentity,
  findIdentityOfUser,
  findPasswordCredential,
  upsertPasswordCredential,
  type IdentityRow,
} from "./connections/store";

function toRecord(user: User, identity: IdentityRow, passwordHash: string | null): LocalCredentialRecord {
  return {
    accountId: identity.subject,
    email: user.email ?? "",
    passwordHash,
    displayName: user.name ?? null,
    phoneNumber: user.phoneNumber ?? null,
    disabled: user.deletedAt != null,
  };
}

/** 自前の身元から記録を作る(資格が無ければハッシュ null) */
async function recordOf(user: User, identity: IdentityRow, tx?: DbTransaction): Promise<LocalCredentialRecord> {
  const credential = await findPasswordCredential(identity.id, tx);
  return toRecord(user, identity, credential?.hash ?? null);
}

/** 自前の身元と資格の上の store。tx を渡せばその中で読み書きする */
/**
 * メールアドレスの自前のアカウント = 同じメールの論理削除されていない行のうち、自前の身元(発行元 local)を持つ最初の行とその身元。
 * users の古い列 provider_type は読まない(D29)。自前のログイン(localLogin)と口の store が使う
 */
export async function findLocalUserByEmail(email: string, tx?: DbTransaction): Promise<{ user: User; identity: IdentityRow } | null> {
  for (const user of await listActiveByEmail(email, tx)) {
    const identity = await findIdentityOfUser(user.id, LOCAL_AUTH_ISSUER, tx);
    if (identity) return { user, identity };
  }
  return null;
}

export function createCredentialStore(tx?: DbTransaction): LocalCredentialStore {
  return {
    async findByEmail(email) {
      const found = await findLocalUserByEmail(email, tx);
      return found ? recordOf(found.user, found.identity, tx) : null;
    },
    async findById(accountId) {
      const identity = await findIdentity({ issuer: LOCAL_AUTH_ISSUER, subject: accountId }, tx);
      if (!identity) return null;
      const user = await findIdentityUser(identity.user_id, tx);
      return user ? recordOf(user, identity, tx) : null;
    },
    async create() {
      throw new AuthOperationUnsupportedError("local", "createAccount (local accounts are created through userService)");
    },
    async update(accountId, patch) {
      if (patch.passwordHash !== undefined && patch.passwordHash !== null) {
        const identity = await findIdentity({ issuer: LOCAL_AUTH_ISSUER, subject: accountId }, tx);
        if (identity) await upsertPasswordCredential(identity.id, patch.passwordHash, tx);
      }
      // users の列(メール・電話、D29 の古い列 local_password)は user の localCredentials が書く
      await localCredentials.update(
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
