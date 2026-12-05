// src/domains/core/auth/services/server/identity/createProviderAccount.ts
//
// 口 auth で提供元のアカウント(メールとパスワード)を作る auth の中の部品。使い手 = createWithIdentity の account の枝と、
// user の受け口 userProviderAccount の auth の項目(../../../plugs/userProviderAccount/providerAccount.ts: 管理画面の作成)。
// 資格の操作の 3 段(../credentials、D58 (1)): ここは ①② まで。③ は呼び手が本体の取引で credentialOps.settle(intent, { userId, tx })。
// 提供元に写すのはメールとパスワードだけ(表示名は写さない、D58 (3))。
// 同じメールは 409(管理画面の作成と同じ文言)、ほかの提供元の誤りはそのまま(500)、未設定は素通し。
// 返すのはアカウントの id(身元の subject)と意図、自前(local)の実装ならパスワードのハッシュ(localPasswordHash。② では何も書かない)。
// 身元(選んだ実装の発行元 × アカウントの id。local は自前の資格も)は settle と同じ取引で呼び手(createWithIdentity・userProviderAccount の項目)が
// ./linkLoginIdentity.ts の linkCreatedAccount で書く

import type { UserProviderAccountHandle } from "@/domains/core/user/types";
import { AuthAccountExistsError } from "@/lib/authBackend/server";
import type { DbTransaction } from "@/lib/crud/server";
import { DomainError } from "@/lib/errors";

import { getAuthOperations, rethrowIfNotConfigured } from "../authPort";
import { credentialOps } from "../credentials";

/** 同じメールのアカウントが在る時の文言(管理画面の作成と同じ) */
export const ACCOUNT_EXISTS_MESSAGE = "同じメールアドレスのユーザーが既に存在します";

/** 提供元のアカウントを作り、アカウントの id と意図を返す */
export async function createProviderAccount(
  input: { email: string; password: string },
  tx?: DbTransaction,
): Promise<UserProviderAccountHandle> {
  try {
    const { accountId, intentId, localPasswordHash } = await credentialOps.createAccount({ email: input.email, password: input.password }, tx);
    return localPasswordHash ? { accountId, intentId, localPasswordHash } : { accountId, intentId };
  } catch (error) {
    rethrowIfNotConfigured(error);
    if (error instanceof AuthAccountExistsError) {
      throw new DomainError(ACCOUNT_EXISTS_MESSAGE, { status: 409 });
    }
    throw error;
  }
}

/** 作ったアカウントを消して意図を閉じる(行の作成が失敗した時の後始末。消す失敗は記録だけ: 呼び手は元の誤りを返す) */
export async function removeProviderAccountQuietly(account: UserProviderAccountHandle, tx?: DbTransaction): Promise<void> {
  await credentialOps.compensateAccount({ issuer: getAuthOperations().accountIssuer(), subject: account.accountId, intentId: account.intentId }, tx);
}
