// src/domains/core/auth/services/server/identity/ownCredential.ts
//
// 居る利用者に自前の資格(自前の身元・用途 login の許可・パスワードのハッシュ)を持たせるただ 1 つの道。呼び手の取引の中で。
// 1 人 = giveOwnCredential、何人もまとめて = giveOwnCredentials(書き換えない形だけ。使い手 = ./firebasePasswordImport)
// 使い手 = ../setAccountPassword.ts(再設定・管理者の設定・本人の変更)・../account/attachPassword.ts(本人が初めて決める)・
// ./createWithIdentity.ts(退会者・古い仮の行がメールの登録で戻る)・受け口 userProviderAccount の giveOwnAccount
// (以前の土台のアカウントだけを持つ論理削除済みの人の、管理画面の作り直し)。
// 自前の身元とパスワードは利用者 1 人に 1 つ。守るのは users の行の鍵: 取ってから自前の身元を読み直し、在れば使い、無ければ作る。
// 一意の制約では守れない: 身元の一意は (issuer, subject) で、subject は作るたびに新しい UUID。資格の一意は身元ごと。
// 行を作る道(新しい人の登録・管理画面の作成)と、自前の身元を持つ人の復元は、利用者の行を同じ取引で先に書くのでここを通らない

import { randomUUID } from "node:crypto";

import { and, asc, inArray, isNull } from "drizzle-orm";

import { UserTable } from "@/domains/core/user/entities/drizzle";
import { lockUserRow } from "@/domains/core/user/services/server/finders/lockUserRow";
import { LOCAL_AUTH_ISSUER } from "@/lib/authBackend/server";
import type { DbTransaction } from "@/lib/crud/server";
import { DomainError } from "@/lib/errors";

import { insertLoginIdentities, insertPasswordCredentials, listLocalCredentialsOfUsers, upsertPasswordCredential } from "../connections/store";
import { localCredentialOf, type CredentialAccount } from "./identityReads";
import { linkLoginIdentity } from "./linkLoginIdentity";

export type GiveOwnCredentialInput = {
  userId: string;
  /** hashPassword の値(取引の前に作る: 計算の間、行の鍵を持たない) */
  hash: string;
  /** もうパスワードが在る時: true = 書き換える / false = 触らない(written false) */
  overwrite: boolean;
};

/** 自前の資格を持たせる。ほかの行に触る前に呼ぶ(鍵の順は users が先)。居ない・論理削除済みの利用者は 404 */
export async function giveOwnCredential(
  { userId, hash, overwrite }: GiveOwnCredentialInput,
  tx: DbTransaction,
): Promise<{ identity: CredentialAccount; written: boolean }> {
  if (!(await lockUserRow(userId, tx))) throw new DomainError("ユーザーが見つかりません", { status: 404 });
  const held = await localCredentialOf(userId, tx);
  if (held?.credential && !overwrite) {
    return { identity: { issuer: held.identity.issuer, subject: held.identity.subject }, written: false };
  }
  const identity =
    held?.identity ?? (await linkLoginIdentity({ userId, issuer: LOCAL_AUTH_ISSUER, subject: randomUUID() }, tx));
  await upsertPasswordCredential(identity.id, hash, tx);
  return { identity: { issuer: identity.issuer, subject: identity.subject }, written: true };
}

/** 利用者の行の鍵をまとめて取る(id の順 = 同時の束が待ち合って止まらない)。取れた id を返す(居ない・論理削除済みは入らない) */
export async function lockUserRows(userIds: readonly string[], tx: DbTransaction): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  const rows = await tx
    .select({ id: UserTable.id })
    .from(UserTable)
    .where(and(inArray(UserTable.id, [...userIds]), isNull(UserTable.deletedAt)))
    .orderBy(asc(UserTable.id))
    .for("update");
  return new Set(rows.map(({ id }) => id));
}

/**
 * giveOwnCredential(overwrite false)を何人もまとめて(人数によらず 5 文)。書いた利用者の id を返す。
 * もうパスワードが在る・居ない・論理削除済みの人は書かずに外す(1 人の形の written false と 404)。1 人でも書けなければ全部が戻る
 */
export async function giveOwnCredentials(entries: ReadonlyArray<{ userId: string; hash: string }>, tx: DbTransaction): Promise<Set<string>> {
  const userIds = entries.map(({ userId }) => userId);
  const locked = await lockUserRows(userIds, tx);
  const held = await listLocalCredentialsOfUsers(userIds, tx);
  const giving = entries.filter(({ userId }) => locked.has(userId) && !held.get(userId)?.hash);
  const created = await insertLoginIdentities(
    giving.filter(({ userId }) => !held.has(userId)).map(({ userId }) => ({ userId, issuer: LOCAL_AUTH_ISSUER, subject: randomUUID() })),
    tx,
  );
  await insertPasswordCredentials(
    giving.map(({ userId, hash }) => {
      const identityId = held.get(userId)?.identityId ?? created.get(userId);
      if (!identityId) throw new Error("自前の身元の行を作れなかった");
      return { identityId, hash };
    }),
    tx,
  );
  return new Set(giving.map(({ userId }) => userId));
}
