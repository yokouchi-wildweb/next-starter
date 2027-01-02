// src/domains/core/auth/services/server/identity/findLocalUserByEmail.ts
//
// メールアドレスの自前のアカウント = 同じメールの論理削除されていない行のうち、自前の身元(発行元 "local")を持つ最初の行とその身元。
// 読み手 = 自前のログイン(../localLogin.ts)・メールの登録の同じメールの確かめ(./createWithIdentity.ts)・dev-admin

import type { User } from "@/domains/core/user/entities";
// user の集約 userService は読まない: 節目の生成リスト経由で auth ↔ user の値の輪になる(末端のモジュールから読む)
import { listActiveByEmail } from "@/domains/core/user/services/server/finders/listActiveByEmail";
import { LOCAL_AUTH_ISSUER } from "@/lib/authBackend/server";
import type { DbTransaction } from "@/lib/crud/server";

import { findIdentityOfUser, type IdentityRow } from "../connections/store";

export async function findLocalUserByEmail(email: string, tx?: DbTransaction): Promise<{ user: User; identity: IdentityRow } | null> {
  for (const user of await listActiveByEmail(email, tx)) {
    const identity = await findIdentityOfUser(user.id, LOCAL_AUTH_ISSUER, tx);
    if (identity) return { user, identity };
  }
  return null;
}
