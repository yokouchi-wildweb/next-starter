// src/domains/core/auth/services/server/account/attachPassword.ts
//
// パスワードをまだ持たない人(外部ログインだけの人・以前の土台の人)にパスワードを足す(D101 D111 (d)、setOwnPassword の本物の保存先)。
// 自前の身元・用途 login の許可・パスワードの資格を 1 つの取引で(../identity/ownCredential.ts)。
// 間に再設定や管理者の設定が先に決めていたら、書き換えずに 409 password_exists

import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";
import { hashPassword } from "@/lib/passwordHash/server";

import { giveOwnCredential } from "../identity/ownCredential";
import { PasswordExistsError } from "./password";

export async function attachPassword({ userId, password }: { userId: string; password: string }): Promise<void> {
  const hash = await hashPassword(password);
  const { written } = await db.transaction((tx) => giveOwnCredential({ userId, hash, overwrite: false }, tx as DbTransaction));
  if (!written) throw new PasswordExistsError();
}
