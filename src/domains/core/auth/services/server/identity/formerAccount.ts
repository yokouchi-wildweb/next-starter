// src/domains/core/auth/services/server/identity/formerAccount.ts
//
// 以前の土台の人の 1 つの判断: 口 auth を自前(local)に移した後、前の実装(Firebase など)のアカウントの身元だけを持つ人。
// 自前のパスワードはまだ無い(在るかは見ない: 呼び手が自前の資格を先に見る)が、再設定・管理者の設定・マイページで決められる。
// - 選んだ口が local の時だけ。ほかの実装なら何も読まずに null(その実装のアカウントは ./passwordAccount.ts が見る)
// - 本登録済みで論理削除されていない利用者だけ(退会者・仮登録は今までの答えのまま)
// - 用途 login の許可のある身元だけ。どの実装の物かは発行元の字面で決め(lib の accountBaseOf)、提供元も env も読まない
// 前のアカウントにパスワードが在ったかは提供元に聞かないと分からないので問わない: 再設定はメールで本人を確かめる

import { USER_REGISTERED_STATUSES } from "@/domains/core/user/constants";
import type { User } from "@/domains/core/user/entities";
// user の集約 userService は読まない: 節目の生成リスト経由で auth ↔ user の値の輪になる(末端のモジュールから読む)
import { findIdentityUser } from "@/domains/core/user/services/server/finders/findIdentityUser";
import { listActiveByEmail } from "@/domains/core/user/services/server/finders/listActiveByEmail";
import { accountBaseOf, authBackendStatus } from "@/lib/authBackend/server";
import type { DbTransaction } from "@/lib/crud/server";

import { listGrantsOfUser, LOGIN_USE } from "../connections/store";
import type { CredentialAccount } from "./identityReads";

function isFormerBase(issuer: string): boolean {
  const base = accountBaseOf(issuer);
  return base !== null && base !== "local";
}

/** 以前の土台のアカウントの身元(複数なら許可の古い方)。以前の土台の人でなければ null */
export async function formerAccountOf(userId: string, tx?: DbTransaction): Promise<CredentialAccount | null> {
  if (authBackendStatus.selected !== "local") return null;
  const [grant] = (await listGrantsOfUser(userId, tx))
    .filter((row) => row.use === LOGIN_USE && isFormerBase(row.issuer))
    .sort((a, b) => a.granted_at.getTime() - b.granted_at.getTime());
  if (!grant) return null;
  const user = await findIdentityUser(userId, tx);
  if (!user || user.deletedAt || !USER_REGISTERED_STATUSES.includes(user.status)) return null;
  return { issuer: grant.issuer, subject: grant.subject };
}

/** そのメールの以前の土台の人(古い利用者から。居なければ null) */
export async function findFormerUserByEmail(email: string): Promise<User | null> {
  if (authBackendStatus.selected !== "local") return null;
  for (const user of await listActiveByEmail(email)) {
    if (await formerAccountOf(user.id)) return user;
  }
  return null;
}
