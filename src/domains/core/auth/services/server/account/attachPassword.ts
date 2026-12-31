// src/domains/core/auth/services/server/account/attachPassword.ts
//
// パスワードをまだ持たない人(外部ログインだけの人・以前の土台の人)にパスワードを足す資格の操作 1 つ(D101 D111 (d)、setOwnPassword の本物の保存先)。保存先は選んだ口 auth の実装:
// - 自前(local): 自前の身元・用途 login の許可・パスワードの資格を 1 つの取引で(../identity/ownCredential.ts)。
//   間に再設定や管理者の設定が先に決めていたら、書き換えずに 409 password_exists
// - 提供元(Firebase など)は資格の操作の 3 段(../credentials、D58 (1)): ①② 取引の外で提供元 → ③ 取引で身元と意図を閉じる
//   - 本人が選んだ実装のアカウントを持つ(外部ログインの Firebase のアカウントなど): そのアカウントにパスワードを決める
//   - 同じメールのアカウントが提供元に在り、ほかの利用者の身元でない: そのアカウントにパスワードを決めて身元を結ぶ(D111 (d))。ほかの人の物は 409
//   - 無い: アカウントを作って身元を結ぶ(行の取引が失敗したら作ったアカウントを消す)
// 提供元に写すのはメールとパスワードだけ(D58 (3))

import { authBackendStatus } from "@/lib/authBackend/server";
import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";
import { DomainError } from "@/lib/errors";
import { hashPassword } from "@/lib/passwordHash/server";

import { getAuthOperations, rethrowIfNotConfigured } from "../authPort";
import { findIdentity } from "../connections/store";
import { credentialOps } from "../credentials";
import { createProviderAccount, removeProviderAccountQuietly } from "../identity/createProviderAccount";
import { providerAccountOf } from "../identity/identityReads";
import { linkAccountIdentity, linkLoginIdentity } from "../identity/linkLoginIdentity";
import { giveOwnCredential } from "../identity/ownCredential";
import { PasswordExistsError } from "./password";

/** 同じメールのアカウントがほかの利用者の物 */
export const PASSWORD_ACCOUNT_TAKEN_MESSAGE = "このメールアドレスのアカウントはほかの利用者が使っています";

export async function attachPassword(input: { userId: string; email: string; password: string }): Promise<void> {
  const { userId, email, password } = input;
  if (authBackendStatus.selected === "local") {
    const hash = await hashPassword(password);
    const { written } = await db.transaction((tx) => giveOwnCredential({ userId, hash, overwrite: false }, tx as DbTransaction));
    if (!written) throw new PasswordExistsError();
    return;
  }

  const held = await providerAccountOf(userId);
  if (held) {
    const intent = await credentialOps.setPassword({ userId, account: held, password });
    await db.transaction((tx) => credentialOps.settle(intent, { userId, tx: tx as DbTransaction }));
    return;
  }

  let existing;
  try {
    existing = await getAuthOperations().findAccountByEmail(email);
  } catch (error) {
    rethrowIfNotConfigured(error);
    throw error;
  }
  if (existing) {
    const account = { issuer: getAuthOperations().accountIssuer(), subject: existing.accountId };
    const owner = await findIdentity(account);
    if (owner && owner.user_id !== userId) throw new DomainError(PASSWORD_ACCOUNT_TAKEN_MESSAGE, { status: 409, code: "account_taken" });
    const intent = await credentialOps.setPassword({ userId, account, password });
    await db.transaction(async (tx) => {
      await linkLoginIdentity({ userId, ...account }, tx as DbTransaction);
      await credentialOps.settle(intent, { userId, tx: tx as DbTransaction });
    });
    return;
  }

  const created = await createProviderAccount({ email, password });
  try {
    await db.transaction(async (tx) => {
      const linked = await linkAccountIdentity({ userId, subject: created.accountId }, tx as DbTransaction);
      if (!linked) throw new Error("attachPassword: 選んだ口の発行元が無い(アカウントの身元を結べない)");
      await credentialOps.settle({ intentId: created.intentId }, { userId, tx: tx as DbTransaction });
    });
  } catch (error) {
    await removeProviderAccountQuietly(created);
    throw error;
  }
}
