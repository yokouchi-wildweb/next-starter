// src/domains/core/user/services/server/localCredentials.ts
//
// 自前の資格の利用者の行の欄(メール・電話)を書く。auth の credentialStore(口 auth の local の store)だけが呼ぶ。
// 読みは無い(自前のアカウントとハッシュは auth の身元と資格の表)。行は利用者の id で指す(呼び手が自前の身元から引く)
// - 呼び手の TX を受ける(tx を渡せばその中で書く)
// - メールは正規化した形で書く。1 メール 1 アカウントのぶつかりは 409(./helpers/emailMatch.ts)
// - 名前・状態はここで書かない(名前は withUserNameGuard の道、状態は changeStatus + recordStatusTransition の道)

import { eq } from "drizzle-orm";

import { UserTable } from "@/domains/core/user/entities/drizzle";
import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";
import { normalizeEmail } from "@/utils/normalizeEmail";

import { withEmailUnique } from "./helpers/emailMatch";
import { userBase } from "./userBase";

export type LocalCredentialPatch = {
  email?: string;
  phoneNumber?: string | null;
};

/** 利用者の行の資格の欄を変える(渡した欄だけ)。在らなければ何もしない */
async function update(userId: string, patch: LocalCredentialPatch, tx?: DbTransaction): Promise<void> {
  const values: Partial<typeof UserTable.$inferInsert> = {};
  if (patch.email !== undefined) values.email = normalizeEmail(patch.email);
  if (patch.phoneNumber !== undefined) values.phoneNumber = patch.phoneNumber;
  if (Object.keys(values).length === 0) return;
  await withEmailUnique(() =>
    (tx ?? db)
      .update(UserTable)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(UserTable.id, userId)),
  );
  userBase.invalidateRequestMemo();
}

export const localCredentials = {
  update,
};
