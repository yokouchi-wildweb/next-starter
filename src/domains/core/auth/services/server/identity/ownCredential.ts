// src/domains/core/auth/services/server/identity/ownCredential.ts
//
// 居る利用者に自前の資格(自前の身元・用途 login の許可・パスワードのハッシュ)を持たせるただ 1 つの道。呼び手の取引の中で。
// 使い手 = ../setAccountPassword.ts(再設定・管理者の設定・本人の変更)・../account/attachPassword.ts(本人が初めて決める)・
// ./createWithIdentity.ts(メールの登録: 新しい人も、戻る退会者・古い仮の行も)・受け口 userProviderAccount の giveOwnAccount
// (以前の土台のアカウントだけを持つ論理削除済みの人の、管理画面の作り直し)。
// 自前の身元とパスワードは利用者 1 人に 1 つ。守るのは users の行の鍵: 取ってから自前の身元を読み直し、在れば使い、無ければ作る。
// 一意の制約では守れない: 身元の一意は (issuer, subject) で、subject は作るたびに新しい UUID。資格の一意は身元ごと。
// 管理画面とデモの作成と、自前の身元を持つ人の復元は、利用者の行を同じ取引で先に書くのでここを通らない(受け口の linkLocalAccount)

import { randomUUID } from "node:crypto";

import { lockUserRow } from "@/domains/core/user/services/server/finders/lockUserRow";
import { LOCAL_AUTH_ISSUER } from "@/lib/authBackend/server";
import type { DbTransaction } from "@/lib/crud/server";
import { DomainError } from "@/lib/errors";

import { upsertPasswordCredential } from "../connections/store";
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
