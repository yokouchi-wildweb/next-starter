// src/domains/core/auth/services/server/identity/identityReads.ts
//
// 利用者のアカウントを身元の表から読む公開の口(auth.identityReads、02-6)。パスワードとロックは資格の表(auth_password_credentials)。
// - identitiesOf(userId): その利用者の身元の全部 / identityFor(userId, issuer): その発行元の身元
// - localCredentialOf(userId): 自前の身元(発行元 "local")とパスワードの資格(ハッシュ・ロックの状態)
// - loginIssuersOf(userIds): 利用者ごとのログインの発行元 / countUsersByLoginIssuer(副問い合わせ): 発行元ごとの数(集計)
// - providerAccountOf(userId): 選んだ口 auth の実装(Firebase など)が持つアカウント = その実装の発行元の身元。
//   自前(local)の実装・その身元が無い利用者(デモ・外部ログインだけ)は null(今までの NOT_PROVIDER_HELD {local, custom} の置き換え)
// 読み書きの本体は ../connections/store.ts(身元の表のただ 1 か所)

import { and, asc, eq, inArray, sql, type SQL } from "drizzle-orm";

import { LOCAL_AUTH_ISSUER } from "@/lib/authBackend/server";
import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";

import { AuthIdentityTable, AuthUseGrantTable } from "../../../entities/drizzle";

import { selectedAccountIssuer } from "../authPort";
import {
  findIdentityOfUser,
  findPasswordCredential,
  listIdentitiesOfUser,
  LOGIN_USE,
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

/** 利用者ごとのログインに使える身元の発行元(用途 login の許可のある身元、発行元の順)。身元の無い利用者は空の並び */
export async function loginIssuersOf(userIds: readonly string[], tx?: DbTransaction): Promise<Map<string, string[]>> {
  const result = new Map<string, string[]>(userIds.map((id) => [id, []]));
  if (userIds.length === 0) return result;
  const rows = await (tx ?? db)
    .selectDistinct({ userId: AuthIdentityTable.user_id, issuer: AuthIdentityTable.issuer })
    .from(AuthIdentityTable)
    .innerJoin(AuthUseGrantTable, and(eq(AuthUseGrantTable.identity_id, AuthIdentityTable.id), eq(AuthUseGrantTable.use, LOGIN_USE)))
    .where(inArray(AuthIdentityTable.user_id, [...userIds]))
    .orderBy(asc(AuthIdentityTable.issuer));
  for (const row of rows) result.get(row.userId)?.push(row.issuer);
  return result;
}

/**
 * 身元を 1 つも持たない利用者の条件(SQL)。userIdColumn = 呼び手の文の users.id(例 sql`users.id`)。
 * 他のドメインが users の行を絞るのに使う(例 demo のゲスト = is_demo かつメールなし かつ身元なし、D52)
 */
export function withoutIdentitySql(userIdColumn: SQL): SQL {
  return sql`NOT EXISTS (SELECT 1 FROM ${AuthIdentityTable} WHERE ${AuthIdentityTable.user_id} = ${userIdColumn})`;
}

/**
 * 利用者の集まり(userIds = 利用者の id を返す副問い合わせ)をログインの発行元ごとに数える(集計の口、SQL の GROUP BY)。
 * issuer null = ログインの身元を持たない利用者(デモ・身元の無い行)。発行元を 2 つ持つ利用者は両方に数える
 */
export async function countUsersByLoginIssuer(userIds: SQL): Promise<Array<{ issuer: string | null; count: number }>> {
  const rows = await db.execute<{ issuer: string | null; count: number }>(sql`
    select li.issuer as issuer, count(distinct ids.id)::int as count
    from (${userIds}) as ids
    left join (
      select distinct i.user_id, i.issuer
      from ${AuthIdentityTable} i
      join ${AuthUseGrantTable} g on g.identity_id = i.id and g.use = ${LOGIN_USE}
    ) as li on li.user_id = ids.id
    group by li.issuer
  `);
  return [...rows].map((row) => ({ issuer: row.issuer ?? null, count: Number(row.count) }));
}
