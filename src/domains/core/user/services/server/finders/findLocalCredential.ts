// src/domains/core/user/services/server/finders/findLocalCredential.ts
//
// 自前(providerType local)の行を秘匿カラム(localPassword = ハッシュ)ごと読む専用ファインダー。呼び手の TX を受ける。
// 読み手は ../localCredentials.ts だけ(口 auth の local の store)。論理削除済みの行も返す(判定は呼び手)。
// 戻り値を HTTP に乗せない(サービスの中で使い切る)

import { and, eq, type SQL } from "drizzle-orm";

import type { User } from "@/domains/core/user/entities";
import { UserTable } from "@/domains/core/user/entities/drizzle";
import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";

async function findLocal(where: SQL, tx?: DbTransaction): Promise<User | null> {
  const [user] = await (tx ?? db)
    .select()
    .from(UserTable)
    .where(and(eq(UserTable.providerType, "local"), where))
    .limit(1);
  return user ?? null;
}

/** local の行をメールで探す */
export function findLocalCredentialByEmail(email: string, tx?: DbTransaction): Promise<User | null> {
  return findLocal(eq(UserTable.email, email.trim()), tx);
}

/** local の行を provider_uid で探す */
export function findLocalCredentialByProviderUid(providerUid: string, tx?: DbTransaction): Promise<User | null> {
  return findLocal(eq(UserTable.providerUid, providerUid), tx);
}
