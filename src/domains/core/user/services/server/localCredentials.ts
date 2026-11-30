// src/domains/core/user/services/server/localCredentials.ts
//
// 自前(providerType local)の資格の行の読み書き。auth の credentialStore(口 auth の local の store)だけが読む。
// - 呼び手の TX を受ける(tx を渡せばその中で読み書きする)
// - 読みは秘匿カラム(localPassword = ハッシュ)を含む生の行(./finders/findLocalCredential.ts)。HTTP に乗せない
// - 書きは渡したハッシュをそのまま書く(スキーマを通さない = 二重にハッシュしない)
// - 名前・状態はここで書かない(名前は withUserNameGuard の道、状態は changeStatus + recordStatusTransition の道)

import { and, eq } from "drizzle-orm";

import { UserTable } from "@/domains/core/user/entities/drizzle";
import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";

import { findLocalCredentialByEmail, findLocalCredentialByProviderUid } from "./finders/findLocalCredential";
import { userBase } from "./userBase";

export type LocalCredentialPatch = {
  email?: string;
  /** @/lib/passwordHash の形のハッシュ(平文を渡さない) */
  localPasswordHash?: string | null;
  phoneNumber?: string | null;
};

/** local の行の資格の欄を変える(渡した欄だけ)。在らなければ何もしない */
async function update(providerUid: string, patch: LocalCredentialPatch, tx?: DbTransaction): Promise<void> {
  const values: Partial<typeof UserTable.$inferInsert> = {};
  if (patch.email !== undefined) values.email = patch.email.trim();
  if (patch.localPasswordHash !== undefined) values.localPassword = patch.localPasswordHash;
  if (patch.phoneNumber !== undefined) values.phoneNumber = patch.phoneNumber;
  if (Object.keys(values).length === 0) return;
  await (tx ?? db)
    .update(UserTable)
    .set({ ...values, updatedAt: new Date() })
    .where(and(eq(UserTable.providerType, "local"), eq(UserTable.providerUid, providerUid)));
  userBase.invalidateRequestMemo();
}

export const localCredentials = {
  findByEmail: findLocalCredentialByEmail,
  findByProviderUid: findLocalCredentialByProviderUid,
  update,
};
