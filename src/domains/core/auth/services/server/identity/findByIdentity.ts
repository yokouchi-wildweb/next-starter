// src/domains/core/auth/services/server/identity/findByIdentity.ts
//
// 身元(D4 の issuer と subject)で利用者を引く auth の公開の口(D15(a))。状態は見ない(退会者を断る呼び手はこれで状態を見る)。
// 身元の表 auth_identities(02-4)の (issuer, subject) の行 → その user_id の利用者(02-5、D29: 古い列 provider_* では引かない)。
// 身元の行が無い = 居ない(埋め戻しの前の DB では既存の利用者も居ない = 埋め戻しを先に流す)

import type { DbTransaction } from "@/lib/crud/server";
import { userService } from "@/domains/core/user/services/server/userService";

import type { BoundUser } from "./boundIdentity";
import { findIdentity } from "../connections/store";

/** 身元の鍵(issuer = 照合したトークンの iss / 項目の宣言した字面 / 自前 "local"、subject = その発行元の中の利用者の id) */
export type IdentityKey = {
  issuer: string;
  subject: string;
};

/** 身元の利用者(秘匿カラムは null)と身元の行の id。居なければ null */
export async function findIdentityWithUser(
  identity: IdentityKey,
  options: { tx?: DbTransaction } = {},
): Promise<{ user: BoundUser; identityId: string } | null> {
  const row = await findIdentity(identity, options.tx);
  if (!row) return null;
  const found = await userService.findIdentityUser(row.user_id, options.tx);
  return found ? { user: { ...found, localPassword: null }, identityId: row.id } : null;
}

/** 身元の利用者(秘匿カラムは null)。居なければ null */
export async function findByIdentity(identity: IdentityKey, options: { tx?: DbTransaction } = {}): Promise<BoundUser | null> {
  return (await findIdentityWithUser(identity, options))?.user ?? null;
}
