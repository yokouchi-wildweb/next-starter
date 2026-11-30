// src/domains/core/auth/services/server/identity/createProviderAccount.ts
//
// 口 auth で提供元のアカウント(メールとパスワード)を作る auth の中の部品。使い手 = createWithIdentity の account の枝と、
// user の受け口 userProviderAccount の auth の項目(../../../plugs/userProviderAccount/providerAccount.ts: 管理画面の作成)。
// 同じメールは 409(管理画面の作成と同じ文言)、ほかの提供元の誤りはそのまま(500)、未設定は素通し。
// 行の provider_type は選んだ実装から(./issuerReading.ts の accountProviderType。K3 で身元の表へ)

import type { UserProviderAccountRef } from "@/domains/core/user/types";
import { AuthAccountExistsError } from "@/lib/authBackend/server";
import type { DbTransaction } from "@/lib/crud/server";
import { DomainError } from "@/lib/errors";

import { getAuthOperations, rethrowIfNotConfigured } from "../authPort";
import { accountProviderType } from "./issuerReading";

/** 同じメールのアカウントが在る時の文言(管理画面の作成と同じ) */
export const ACCOUNT_EXISTS_MESSAGE = "同じメールアドレスのユーザーが既に存在します";

/** 提供元のアカウントを作り、行に書く provider_type・provider_uid を返す */
export async function createProviderAccount(
  input: { email: string; password: string; displayName?: string },
  tx?: DbTransaction,
): Promise<UserProviderAccountRef> {
  const providerType = accountProviderType();
  try {
    const { accountId } = await getAuthOperations(tx).createAccount({
      email: input.email,
      password: input.password,
      displayName: input.displayName || undefined,
    });
    return { providerType, providerUid: accountId };
  } catch (error) {
    rethrowIfNotConfigured(error);
    if (error instanceof AuthAccountExistsError) {
      throw new DomainError(ACCOUNT_EXISTS_MESSAGE, { status: 409 });
    }
    throw error;
  }
}

/** 作ったアカウントを消す(行の作成が失敗した時の後始末。消す失敗は記録だけ: 呼び手は元の誤りを返す) */
export async function removeProviderAccountQuietly(account: UserProviderAccountRef, tx?: DbTransaction): Promise<void> {
  await getAuthOperations(tx)
    .deleteAccount(account.providerUid)
    .catch((error: unknown) => {
      console.error("[auth] failed to delete the provider account after a failed insert", error);
    });
}
