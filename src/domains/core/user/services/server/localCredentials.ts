// src/domains/core/user/services/server/localCredentials.ts
//
// 自前の資格の利用者の行の欄(メール・電話・古い列 local_password)を書く。auth の credentialStore(口 auth の local の store)だけが呼ぶ。
// 読みは無い(自前のアカウントとハッシュは auth の身元と資格の表、D29)。古い列 local_password は 02-10 まで書き続ける
// - 行は自前の身元の subject(= 作り手が provider_uid に書いた値)で指す: 書き込みの的としてだけ古い列 provider_type・provider_uid を使う
// - 呼び手の TX を受ける(tx を渡せばその中で書く)
// - 書きは渡したハッシュをそのまま書く(スキーマを通さない = 二重にハッシュしない)
// - 名前・状態はここで書かない(名前は withUserNameGuard の道、状態は changeStatus + recordStatusTransition の道)

import { and, eq } from "drizzle-orm";

import { UserTable } from "@/domains/core/user/entities/drizzle";
import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";
import { normalizeEmail } from "@/utils/normalizeEmail";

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
  if (patch.email !== undefined) values.email = normalizeEmail(patch.email);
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
  update,
};
