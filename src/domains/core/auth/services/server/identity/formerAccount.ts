// src/domains/core/auth/services/server/identity/formerAccount.ts
//
// 以前の土台の人の 1 つの判断: 口 auth を自前(local)に移した後、前の実装(Firebase など)のアカウントの身元だけを持つ人。
// 自前のパスワードはまだ無い(在るかは見ない: 呼び手が自前の資格を先に見る)が、再設定・管理者の設定・マイページで決められる。
// - 選んだ口が local の時だけ。ほかの実装なら何も読まずに null(その実装のアカウントは ./passwordAccount.ts が見る)
// - 本登録済みで論理削除されていない利用者だけ(退会者・仮登録は今までの答えのまま)。
//   論理削除済みの人は deletedFormerAccountOf が見る(管理画面の作り直しだけが使う)
// - 用途 login の許可のある身元だけ。以前の土台の物かは発行元の字面で決め(./formerBase.ts)、提供元も env も読まない
// 前のアカウントにパスワードが在ったかは提供元に聞かないと分からないので問わない: 再設定はメールで本人を確かめる

import { USER_REGISTERED_STATUSES } from "@/domains/core/user/constants";
import type { User } from "@/domains/core/user/entities";
// user の集約 userService は読まない: 節目の生成リスト経由で auth ↔ user の値の輪になる(末端のモジュールから読む)
import { findIdentityUser } from "@/domains/core/user/services/server/finders/findIdentityUser";
import { listActiveByEmail } from "@/domains/core/user/services/server/finders/listActiveByEmail";
import { authBackendStatus } from "@/lib/authBackend/server";
import type { DbTransaction } from "@/lib/crud/server";

import { listGrantsOfUser, LOGIN_USE } from "../connections/store";
import { isFormerBaseIssuer } from "./formerBase";
import type { CredentialAccount } from "./identityReads";

/** 以前の土台の身元の login の許可(複数なら古い方)。自前を選んでいなければ何も読まずに null */
async function formerLoginOf(userId: string, tx?: DbTransaction): Promise<CredentialAccount | null> {
  if (authBackendStatus.selected !== "local") return null;
  const [grant] = (await listGrantsOfUser(userId, tx))
    .filter((row) => row.use === LOGIN_USE && isFormerBaseIssuer(row.issuer))
    .sort((a, b) => a.granted_at.getTime() - b.granted_at.getTime());
  return grant ? { issuer: grant.issuer, subject: grant.subject } : null;
}

/** 以前の土台のアカウントの身元(複数なら許可の古い方)。以前の土台の人でなければ null */
export async function formerAccountOf(userId: string, tx?: DbTransaction): Promise<CredentialAccount | null> {
  const account = await formerLoginOf(userId, tx);
  if (!account) return null;
  const user = await findIdentityUser(userId, tx);
  if (!user || user.deletedAt || !USER_REGISTERED_STATUSES.includes(user.status)) return null;
  return account;
}

/**
 * 論理削除済みの人の以前の土台のアカウントの身元(管理画面の作り直し。受け口 userProviderAccount の formerAccountOf)。
 * 状態は見ない: 自前の資格を持つ人の作り直しと同じ。論理削除されていなければ null
 */
export async function deletedFormerAccountOf(userId: string, tx?: DbTransaction): Promise<CredentialAccount | null> {
  const account = await formerLoginOf(userId, tx);
  if (!account) return null;
  const user = await findIdentityUser(userId, tx);
  return user?.deletedAt ? account : null;
}

/** そのメールの以前の土台の人(古い利用者から。居なければ null) */
export async function findFormerUserByEmail(email: string): Promise<User | null> {
  if (authBackendStatus.selected !== "local") return null;
  for (const user of await listActiveByEmail(email)) {
    if (await formerAccountOf(user.id)) return user;
  }
  return null;
}
