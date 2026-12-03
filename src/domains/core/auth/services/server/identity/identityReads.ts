// src/domains/core/auth/services/server/identity/identityReads.ts
//
// 利用者のアカウントを身元の表から読む公開の口(auth.identityReads、02-6、D29)。users の古い列 provider_type・provider_uid・
// local_password とロックの列は読まない(古い列は作り手がまだ書くが、読むのは 02-4 の埋め戻し・確かめだけ)。
// - identitiesOf(userId): その利用者の身元の全部 / identityFor(userId, issuer): その発行元の身元
// - localCredentialOf(userId): 自前の身元(発行元 "local")とパスワードの資格(ハッシュ・ロックの状態)
// - providerAccountOf(userId): 選んだ口 auth の実装(Firebase など)が持つアカウント = その実装の発行元の身元。
//   自前(local)の実装・その身元が無い利用者(デモ・外部ログインだけ)は null(今までの NOT_PROVIDER_HELD {local, custom} の置き換え)
// 読み書きの本体は ../connections/store.ts(身元の表のただ 1 か所)

import { LOCAL_AUTH_ISSUER } from "@/lib/authBackend/server";
import type { DbTransaction } from "@/lib/crud/server";

import { selectedAccountIssuer } from "../authPort";
import {
  findIdentityOfUser,
  findPasswordCredential,
  listIdentitiesOfUser,
  type IdentityRow,
  type PasswordCredentialRow,
} from "../connections/store";

/** 身元の鍵(D4: 発行元の字面と subject)。提供元のアカウントの id = subject */
export type CredentialAccount = { issuer: string; subject: string };

/** 自前の身元とパスワードの資格(資格の無い自前の身元は credential null) */
export type LocalCredential = { identity: IdentityRow; credential: PasswordCredentialRow | null };

export function identitiesOf(userId: string, tx?: DbTransaction): Promise<IdentityRow[]> {
  return listIdentitiesOfUser(userId, tx);
}

export function identityFor(userId: string, issuer: string, tx?: DbTransaction): Promise<IdentityRow | null> {
  return findIdentityOfUser(userId, issuer, tx);
}

/** 自前の身元とその資格(自前の身元が無ければ null) */
export async function localCredentialOf(userId: string, tx?: DbTransaction): Promise<LocalCredential | null> {
  const identity = await findIdentityOfUser(userId, LOCAL_AUTH_ISSUER, tx);
  if (!identity) return null;
  return { identity, credential: await findPasswordCredential(identity.id, tx) };
}

/** 選んだ実装が持つアカウント(無い・自前の実装・未設定は null) */
export async function providerAccountOf(userId: string, tx?: DbTransaction): Promise<CredentialAccount | null> {
  const issuer = selectedAccountIssuer();
  if (!issuer || issuer === LOCAL_AUTH_ISSUER) return null;
  const identity = await findIdentityOfUser(userId, issuer, tx);
  return identity ? { issuer: identity.issuer, subject: identity.subject } : null;
}
